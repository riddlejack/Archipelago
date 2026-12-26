// THE GROUND OF A DRAFT: what each spot of the four squares is made of, and its colour. The map says what it knows, land cover the rest, the
// satellite what is green within a town and which colour the grass, the rock and the earth of this place are (photocopy/surface.py's rules).
import { shopfronts } from './trade-words';
import type { ColumnDoc } from '../afar';
import type { Ring, WorldDoc } from '../load';
import { beds, strip, worn, type Beds } from './beds';
import { packed } from './heights';
import { RINGS, dice, turn, type Files, type Plot, type Rgb, type Shape } from './plot';
import { at, blur, distance, lumps } from './raster';
import { fill } from './roads-field';
import type { Seen } from './sat';
import { paintOf, parcels, quarters, rowed, sown, type Paint } from './vineyards';

export const SOIL = 0, GRASS = 1, FOREST = 2, ASPHALT = 3, PAVING = 4, SAND = 5, ROCK = 6, GRAVEL = 7, FIELD = 8, SNOW = 9, SCRUB = 10, BED = 11, COBBLE = 12, PITCH = 13, ROOFTOP = 14, DECK = 15;
/** linear, where nothing measured says otherwise */
const ALBEDO: Rgb[] = [[0.17, 0.125, 0.085], [0.075, 0.115, 0.035], [0.055, 0.06, 0.03], [0.075, 0.075, 0.077], [0.26, 0.25, 0.235], [0.4, 0.33, 0.23], [0.23, 0.215, 0.195], [0.24, 0.215, 0.18], [0.16, 0.14, 0.065], [0.8, 0.82, 0.85], [0.13, 0.125, 0.06], [0.12, 0.115, 0.09], [0.17, 0.16, 0.15], [0.07, 0.13, 0.05], [0.2, 0.2, 0.2], [0.2, 0.15, 0.1]];
const COVER: Record<string, number> = { barren: SOIL, crop: FIELD, forest: FOREST, grass: GRASS, mangrove: FOREST, moss: SCRUB, shrub: SCRUB, snow: SNOW, urban: PAVING, wetland: GRASS };
const USE: Record<string, number> = {
  grass: GRASS, park: GRASS, garden: GRASS, lawn: GRASS, village_green: GRASS, cemetery: GRASS, grave_yard: GRASS, meadow: GRASS, golf_course: GRASS, fairway: GRASS, green: PITCH, bunker: SAND, beach: SAND, sand: SAND, dune: SAND,
  forest: FOREST, wood: FOREST, scrub: SCRUB, heath: SCRUB, pitch: PITCH, playground: SAND, farmland: FIELD, orchard: GRASS, vineyard: SOIL, allotments: GRASS, bare_rock: ROCK, rock: ROCK, stone: ROCK, scree: GRAVEL, shingle: GRAVEL, glacier: SNOW,
  wetland: GRASS, grassland: GRASS, pedestrian: PAVING, plaza: PAVING, pier: DECK, track: PITCH, parking: ASPHALT, runway: ASPHALT, taxiway: ASPHALT, apron: ASPHALT, construction: SOIL, quarry: GRAVEL, recreation_ground: GRASS, fell: SCRUB,
  cliff: ROCK, breakwater: ROCK, groyne: ROCK, jetty: PAVING, mole: PAVING, quay: PAVING, marsh: GRASS, swamp: FOREST, tidalflat: SAND, mud: SOIL, salt_marsh: GRASS, reedbed: GRASS, saltmarsh: GRASS, flowerbed: SOIL, shrubbery: SCRUB, tundra: SCRUB };
const LAID: Record<string, number> = { sett: COBBLE, cobblestone: COBBLE, unhewn_cobblestone: COBBLE, pebblestone: COBBLE, paving_stones: PAVING, bricks: PAVING, brick: PAVING, stone: PAVING, tiles: PAVING, asphalt: ASPHALT, concrete: ASPHALT, gravel: GRAVEL, fine_gravel: GRAVEL, compacted: GRAVEL, ground: SOIL, dirt: SOIL, earth: SOIL, unpaved: SOIL, grass: GRASS, wood: DECK, sand: SAND };
/** where much of a town's ground is bare earth */
/** where towns are floored with earth */
/** and where most of the town's ground is */
export const SANDY = /^(A[FO]|B[DFIJW]|C[DFGIM]|DJ|E[RT]|G[AHMNQW]|HT|IN|K[EHM]|L[ARS]|M[GLMRWZ]|N[AEGIP]|P[GK]|RW|S[DLNOSTZ]|T[DGLZ]|UG|YE|Z[MW])$/;
export const EARTHEN = /^(A[FO]|B[DFIJTWO]|C[DFGIMUV]|D[JZ]|E[GRTH]|G[AHMNQW]|HT|HN|I[DNQR]|JM|K[EHMG]|L[AKRSY]|M[AGLMNRWZ]|N[AEGIP]|P[EGHKY]|RW|S[DLNOSTYZV]|T[DGJLMNZ]|U[GZ]|V[EN]|YE|Z[AMW])$/;
/** where the ground before a bazaar's shops is a yard of worn tar between the walk and a paved step along the doors, old town or not */
export const YARDS = /^(IN|PK|BD|NP|LK)$/;
const OPEN = new Set(['pedestrian', 'plaza', 'marketplace', 'parking', 'playground', 'jetty', 'quay']);
const SMALL_STONES = new Set('IT VA SM CZ SK PL AT DE HU LU BE DK SE LV LT EE PT'.split(' '));
/** where a suburb is its houses on their lawns, and its shops are halls behind parking lots on the main road, like anywhere else's */
export const LAWNED = /^(US|CA|AU|NZ)$/;
/** Where people have lawns: streets of houses lie as thick there as a small town's middle does elsewhere, and are none. */
/** A village of Europe's green country, which has grass between its houses and right up to the walls. */
const verdant = (plot: Plot): boolean => plot.kit.kind === 'country' && !plot.old && plot.kit.biome !== 12 && /^(CH|AT|LI|DE|FR|IT|SI|AD|ES|NO|SE|FI|IS|PL|CZ|SK|LU|GB|IE)$/.test(plot.kit.cc);
export const LAWNS = /^(US|CA|AU|NZ|ZA|GB|IE)$/;
/** short grass that somebody cuts */
const CUT = new Set(['grass', 'park', 'garden', 'lawn', 'village_green', 'cemetery', 'grave_yard', 'golf_course', 'fairway', 'green', 'pitch', 'recreation_ground']);
const BUILT = new Set([ASPHALT, PAVING, COBBLE, ROOFTOP, DECK]), BUILDS = Uint8Array.from({ length: 256 }, (_, c) => (BUILT.has(c) ? 1 : 0));
const LUM = [0.3, 0.6, 0.1];
/** the hue of earth that people walk on: a satellite's point in a town is half roofs and trees, and tells only how light it is */
const EARTH: Rgb = [0.30, 0.215, 0.15];
/** Where the ground is red, deeply weathered and full of iron (ferralsols, nitisols and red luvisols on the soil map of the world): south, north, west, east. As it lies
 *  bare beside a road in Thika. */
const RED: Rgb = [0.30, 0.148, 0.08] /* (dusty and trodden, as in a town) */, IRON = [[-1.7, 1.3, 34, 38], [-4.6, 2.6, 28.8, 34], [4.6, 11, -15, 15], [-13, 4.6, 12.5, 28.8], [-16.5, -9, 28.8, 36], [-22.5, -13, 45.5, 50], [8.3, 18.6, 73.2, 76.5], [12, 18.6, 76.5, 79.6], [11.2, 15, 106.2, 108.8],
  [-26, -20, -54, -46.8], [-20, -12.5, -53, -44], [-28, -24, -57.4, -53.5], [2, 7.5, 95.2, 99.5]];
const iron = (lat: number, lon: number): boolean => IRON.some(([a, b, c, d]) => lat > a && lat < b && lon > c && lon < d);
/** what shows the beds under it on a slope */
/** what grows close together, in towns between things that do not */
const LEAFY = new Set([GRASS, FOREST, SCRUB, PITCH]);
const OPEN_LAND = new Set([SOIL, GRASS, FOREST, ROCK, GRAVEL, SCRUB]);

/** The month's usual temperature inland at a latitude, less 6.5 degrees a kilometre (surface.py). */
export function warmth(lat: number, month: number, elevation: number): number {
  const a = Math.abs(lat), year = 27.5 - 0.0085 * a * a, swing = Math.min(a * 0.33, 17), peak = lat >= 0 ? 7.5 : 1.5;
  return year + swing * Math.cos(((month - peak) / 12) * 2 * Math.PI) - 0.0065 * Math.max(elevation, 0);
}

/** The rings of every rough copy, before anything is known of how the ground lies there. (No files: whoever hears of one goes and fetches it.) */
export const bareRings = (): Ring[] => RINGS.map(({ half, n }, r) => ({ half, cx: 0, cz: 0, cell: (2 * half) / n, height: { file: '', min: 0, max: 0, n }, colour: '', classes: { file: '', n: r === 0 ? 2048 : n }, sky: null }));
export interface Grounds { /** the rock's beds, for the near square's picture */ beds: Beds | null; files: Files; rings: Ring[]; /** classes of each ring */ classes: Uint8Array<ArrayBuffer>[]; /** a byte a metre of the near ring, for the plants */ low: Uint8Array<ArrayBuffer>; /** share of the near square's ground that is built on */ built: number; /** the rock's beds, in layered land */ column: { file: Uint8Array<ArrayBuffer>; doc: Omit<ColumnDoc, 'beds'>; tall: number; told: number } | null }

/** Sums that need nothing but what they are given, and may be done beside the rest (helper.ts). */
/** The classes as the viewer gets them: what lies under a house is a roof's, a step inside its walls, so that nothing that is strewn or set by class comes up through its floor. A shed or a kiosk has
 *  no ground a step inside its walls, and trees of the wood beside it stood in there: all of it is roof. */
export function floored(k: Uint8Array<ArrayBuffer>, roof: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = k.slice(), deep = new Uint8Array(1024 * 1024);
  const lay = (j: number, i: number): void => { for (const o of [0, 1, 2048, 2049]) if (!BUILT.has(k[j * 4096 + i * 2 + o])) out[j * 4096 + i * 2 + o] = ROOFTOP; };
  for (let j = 1; j < 1023; j++) for (let i = 1; i < 1023; i++) { const q = j * 1024 + i; if (roof[q] && roof[q - 1] && roof[q + 1] && roof[q - 1024] && roof[q + 1024]) { deep[q] = 1; lay(j, i); } }
  for (let j = 2; j < 1022; j++) for (let i = 2; i < 1022; i++) {
    const q = j * 1024 + i;
    if (!roof[q] || deep[q]) continue;
    let by = false;
    for (let v = -2; v <= 2 && !by; v++) for (let u = -2; u <= 2 && !by; u++) by = deep[q + v * 1024 + u] === 1;
    if (!by) lay(j, i);
  }
  return out;
}
export type Aside = { sum: 'colour'; k: Uint8Array<ArrayBuffer>; n: number; cell: number; half: number; s: Seen | null; kit: Record<string, Rgb>; ring: number; corner: readonly [number, number]; beds: Beds | null; h: Float32Array; vines: Paint | null } | { sum: 'sky'; h: Float32Array<ArrayBuffer>; n: number; cell: number; roof: Uint8Array<ArrayBuffer> | null; tall: number };
export const work = (a: Aside): Uint8ClampedArray<ArrayBuffer> => (a.sum === 'colour' ? colour(a.k, a.n, a.cell, a.half, a.s, a.kit, a.ring, a.corner, a.beds, a.h, a.vines) : sky(a.h, a.n, a.cell, a.roof, a.tall));

/** Where houses stand on the near square, a byte a metre, and how high they are on the whole. */
export interface Roofs { on: Uint8Array<ArrayBuffer>; tall: number }
export function housed(plot: Plot): Roofs {
  const on = new Uint8Array(1024 * 1024);
  for (const b of plot.map.building ?? []) if (b.props.is_underground !== true) fill(b.p, RINGS[0].half, 1024, (j, a, e) => { on.fill(1, j * 1024 + a, j * 1024 + e + 1); });
  return { on, tall: tops(plot) };
}
const STREETS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified']);
/** All that the ground past the near square needs of the map besides its own layers. */
export const outside = (plot: Plot): Plot['map'] => ({ segment: (plot.map.segment ?? []).filter((s) => s.kind === 2 && STREETS.has(String(s.props.class ?? ''))).map((s) => ({ ...s, props: { class: s.props.class } })) });

/** A layer with as much of the map's words as the ground asks for. */
export const bared = (layer: Shape[]): Shape[] => layer.filter((s) => s.kind === 3 && s.layer !== 'water').map((s) => ({ ...s, props: Object.fromEntries(['class', 'subtype', 'surface'].filter((k) => s.props[k] !== undefined).map((k) => [k, s.props[k]])) }));

/** Where people floor little of a town, each owner does it before the own door or doesn't: whose ground is paved, a square a metre. It ends along the
 *  line between two houses, and a few steps out from the wall, never in a curve across the open. */
function forecourts(plot: Plot, thick: Float32Array, sandy: boolean): Uint8Array {
  const n = 1024, H = n / 2, who = new Uint16Array(n * n), off = new Float32Array(n * n).fill(1e6), dx = new Int16Array(n * n), dz = new Int16Array(n * n), out = [0], lies: [number, number][] = [[1, 0]], doors = new Uint8Array(n * n), [ex, ez] = plot.frame.corner, trade = (plot.map.place ?? []).flatMap((q) => (q.p[0] ? [q.p[0]] : []));
  for (const s of plot.map.place ?? []) if (s.p[0]) { const i = Math.floor(s.p[0][0]) + H, j = Math.floor(s.p[0][1]) + H; if (i > 2 && j > 2 && i < n - 3 && j < n - 3) for (let b = -3; b <= 3; b++) doors.fill(1, (j + b) * n + i - 3, (j + b) * n + i + 4); }
  for (const s of plot.map.building ?? []) {
    if (s.kind !== 3 || s.props.is_underground === true || out.length > 65000) continue;
    let all = 0, sum = 0, shop = 0, x = 0, z = 0;
    fill(s.p, H, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) { who[o] = out.length; off[o] = 0; all++; sum += thick[o]; shop += doors[o]; x += (o & 1023) - H; z += j - H; } });
    if (!all) continue;
    const t = sum / all, u = dice(Math.round(x / all - ex), Math.round(z / all - ez), 'yard');
    // (it runs along the walls, with corners, not round the house at a distance)
    let long = 0, lie: [number, number] = [1, 0], shops = 0;
    for (let r = s.p[0], i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const a = r[i] - r[j], b = r[i + 1] - r[j + 1], L = Math.hypot(a, b); if (L > long) { long = L; lie = [a / L, b / L]; } }
    lies.push(lie);
    for (const q of trade) if ((q[0] - x / all) ** 2 + (q[1] - z / all) ** 2 < 2000) shops++;
    // (between the shops of a town's middle there is no bare corner left)
    if (shops > 4 && t > 0.2 && !sandy) { out.push(42); continue; }
    out.push(sandy ? (shop ? 2.5 + 4 * u : u < (t - 0.3) * 1.6 ? 1.5 + 6 * u : 0) : t > 0.5 ? 42 : shop ? 7 + 5 * u : u < (t - 0.22) * 3.2 ? 3 + 9 * u : 0); // (how far out from the wall)
  }
  // each square's nearest house, handed on from square to square, down and up again
  const ask = (o: number, q: number, a: number, b: number): void => { if (!who[q]) return; const x = dx[q] + a, z = dz[q] + b, d = x * x + z * z; if (d < off[o]) { off[o] = d; who[o] = who[q]; dx[o] = x; dz[o] = z; } };
  for (let j = 1; j < n - 1; j++) { for (let i = 1, o = j * n + 1; i < n - 1; i++, o++) { ask(o, o - n, 0, 1); ask(o, o - n - 1, 1, 1); ask(o, o - n + 1, -1, 1); ask(o, o - 1, 1, 0); } for (let i = n - 2, o = j * n + i; i > 0; i--, o--) ask(o, o + 1, -1, 0); }
  for (let j = n - 2; j > 0; j--) { for (let i = 1, o = j * n + 1; i < n - 1; i++, o++) { ask(o, o + n, 0, -1); ask(o, o + n - 1, 1, -1); ask(o, o + n + 1, -1, -1); ask(o, o - 1, 1, 0); } for (let i = n - 2, o = j * n + i; i > 0; i--, o--) ask(o, o + 1, -1, 0); }
  const got = new Uint8Array(n * n);
  for (let o = 0; o < got.length; o++) if (who[o]) { const [u, v] = lies[who[o]]; if (Math.max(Math.abs(dx[o] * u + dz[o] * v), Math.abs(dz[o] * u - dx[o] * v)) <= out[who[o]]) got[o] = 1; }
  return got;
}

/** The ways from the pavement to the doors of shops, straight out from their walls, as squares of a metre. */
function ways(plot: Plot): Uint8Array {
  const n = 1024, H = n / 2, got = new Uint8Array(n * n), walls = new Map<number, number[][]>(), key = (x: number, z: number): number => (Math.floor(z / 16) + 64) * 256 + Math.floor(x / 16) + 64;
  for (const b of plot.map.building ?? []) if (b.kind === 3 && b.p[0]) for (let r = b.p[0], i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]);
    if (L < 2 || Math.max(Math.abs(r[i]), Math.abs(r[i + 1])) > H) continue;
    for (let t = 0; t <= L + 15; t += 16) { const f = Math.min(1, t / L), q = key(r[j] + (r[i] - r[j]) * f, r[j + 1] + (r[i + 1] - r[j + 1]) * f), l = walls.get(q); if (l) l.push([r[j], r[j + 1], r[i], r[i + 1], L]); else walls.set(q, [[r[j], r[j + 1], r[i], r[i + 1], L]]); }
  }
  for (const s of plot.map.place ?? []) if (s.p[0]) {
    const [x, z] = s.p[0];
    let best = 9, at: number[] | null = null;
    for (const a of [-16, 0, 16]) for (const b of [-16, 0, 16]) for (const [ax, az, bx, bz, L] of walls.get(key(x + a, z + b)) ?? []) {
      const ux = (bx - ax) / L, uz = (bz - az) / L, t = Math.max(1, Math.min(L - 1, (x - ax) * ux + (z - az) * uz)), d = Math.hypot(ax + ux * t - x, az + uz * t - z);
      if (d < best) { best = d; at = [ax + ux * t, az + uz * t, ux, uz]; }
    }
    if (!at) continue;
    const [px, pz, ux, uz] = at; // (either side of the wall: under the house nothing asks)
    fill([[[-1, -16], [1, -16], [1, 16], [-1, 16]].flatMap(([a, b]) => [px + ux * a * 1.2 - uz * b, pz + uz * a * 1.2 + ux * b])], H, n, (j, a, e) => { got.fill(1, j * n + a, j * n + e + 1); });
  }
  return got;
}

/** What the squares have in common: how thickly houses stand, and how people keep the ground between them. */
interface Lie { thick: Float32Array; dry: boolean; mown: number; yard: Float32Array | null; from: Float32Array | null }
function lie(plot: Plot, sat: Seen | null, { on: roof }: Roofs): Lie {
  const thick = Float32Array.from(roof), city = plot.living === 'city';
  blur(thick, 1024, 22);
  // where even the country is hardly green, bare earth lies wherever nobody waters it
  const dry = !!sat && usual(sat) < 0.16;
  // (round the houses of a suburb the grass is mown, whatever the map's coarse cover takes it for)
  // (and out of town, in the countries of lawns, a smaller piece round every house)
  const mown = plot.living === 'suburb' ? 22 : !city && !dry && LAWNS.test(plot.kit.cc) ? 15 : 0;
  return { thick, dry, mown, yard: mown ? distance((o) => roof[o] > 0, 1024, 1, mown + 2) : null, from: city ? null : distance((o) => roof[o] > 0, 1024, 1, 5) };
}

/** A square as it lay before there were streets: what covers it, by the map and by what the satellite saw. */
interface Bare { k: Uint8Array<ArrayBuffer>; told: Uint8Array; cover: Uint8Array }
/** ... of the near one, with the squares of a metre where the grass is cut: nothing in it hangs on the streets, so somebody else makes it while they are laid (helper.ts). */
export interface Early extends Bare { lies: Lie; low: Uint8Array<ArrayBuffer> }
export function early(plot: Plot, layer: Shape[], sat: Seen | null, houses: Roofs): Early {
  const lies = lie(plot, sat, houses), low = new Uint8Array(1024 * 1024);
  return { lies, low, ...begun(plot, 0, layer, sat, lies, low) };
}
function begun(plot: Plot, r: number, layer: Shape[], s: Seen | null, { thick, dry, from }: Lie, low: Uint8Array): Bare {
  const { kit } = plot, city = plot.living === 'city', earthen = EARTHEN.test(kit.cc), sandy = city && SANDY.test(kit.cc), lat = plot.frame.lat, prairie = kit.biome === 8 && lat > 0, grassy = verdant(plot), [ex, ez] = plot.frame.corner, H = RINGS[0].half;
  const l = plot.lands[r], n = r === 0 ? 2048 : l.n, cell = (2 * l.half) / n, k = new Uint8Array(n * n).fill(lat < 40 && lat > -40 && !prairie ? SCRUB : GRASS), told = new Uint8Array(n * n);
  const cover = new Uint8Array(n * n);
  for (const q of layer) if (q.layer === 'land_cover' && q.kind === 3) { const c = COVER[String(q.props.subtype ?? q.props.class)]; if (c !== undefined) fill(q.p, l.half, n, (j, a, e) => { k.fill(c, j * n + a, j * n + e + 1); cover.fill(c + 1, j * n + a, j * n + e + 1); }); }
  // on the great plains of the north the map takes tall grass for shrubs; those stand in thickets, far apart
  if (prairie) for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) if (k[o] === SCRUB) { const x = (i + 0.5) * cell - l.half - ex, z = (j + 0.5) * cell - l.half - ez; if (lumps(x, z, 45) * 0.7 + lumps(x, z, 11, 2) * 0.3 < 0.74) k[o] = GRASS; }
  // ---- a town between its houses: green where the satellite sees green, else what towns are floored with there
  if (r < 2) for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    if (k[o] !== PAVING) continue;
    const x = (i + 0.5) * cell - l.half, z = (j + 0.5) * cell - l.half, t = Math.max(Math.abs(x), Math.abs(z)) < H - 1 ? at(thick, 1024, H, x, z) : 0.3, g = s ? green(s, x, z) : 0.35, wob = lumps(x - ex, z - ez, 9) * 0.6 + lumps(x - ex, z - ez, city ? 5 : 2.7, 2) * 0.4;
    if (t > (sandy ? 0.62 : 0.42 - (g > 0.55 ? 0 : 0.06))) continue;
    // among walls people pave the ground; round houses that stand by themselves it is a garden's
    const leafy = city ? g * 1.15 + (0.25 - t) * 0.7 + (wob - 0.5) * 0.25 - (dry ? 0.1 : 0) : g * 1.15 + (0.3 - t) * 1.1 + (wob - 0.5) * 0.5 - (dry ? 0.12 : 0);
    k[o] = leafy > (city ? 0.58 : dry ? 0.42 : 0.24) ? GRASS : (leafy > (city ? 0.45 : 0.27) || t < 0.1 || (!city && t < 0.3)) && !(city && !earthen) ? SOIL : (sandy ? wob > 0.2 + t * 0.45 : city && earthen && t < 0.3 && wob > 0.5) ? SOIL : PAVING;
    // (round the houses of a suburb where it rains enough lie lawns, whatever a dot of the satellite's saw of drives and shade there)
    if (k[o] === SOIL && (plot.living === 'suburb' || grassy) && !dry && !earthen) k[o] = GRASS;
    if (k[o] === PAVING && from && r === 0 && from[(o >> 12) * 1024 + ((o & 2047) >> 1)] > 3) k[o] = dry ? SOIL : GRASS;
  }
  // ---- what the map says, the widest first
  const said: { a: number; c: number; q: Shape; w: string }[] = [];
  for (const q of layer) if (q.kind === 3 && q.layer !== 'land_cover' && q.layer !== 'water') {
    const w = String(q.props.class ?? q.props.subtype ?? ''), c = OPEN.has(w) ? LAID[String(q.props.surface ?? '')] ?? (SMALL_STONES.has(kit.cc) && ['plaza', 'pedestrian', 'marketplace'].includes(w) ? COBBLE : USE[w]) : USE[w] ?? USE[String(q.props.subtype ?? '')];
    if (c === undefined || (q.layer === 'infrastructure' && !['pier', 'jetty', 'quay', 'breakwater', 'groyne', 'mole', 'runway', 'taxiway', 'apron'].includes(w))) continue;
    said.push({ a: Math.abs(turn(q.p[0])), c, q, w });
  }
  for (const { c, q, w } of said.sort((a, b) => b.a - a.a)) {
    fill(q.p, l.half, n, (j, a, e) => { k.fill(c, j * n + a, j * n + e + 1); told.fill(1, j * n + a, j * n + e + 1); });
    if (r === 0) fill(q.p, H, 1024, (j, a, e) => { low.fill(CUT.has(w) && (c === GRASS || c === PITCH) ? 254 : w === 'vineyard' ? 251 /* (no bush of the open country among the rows) */ : 0, j * 1024 + a, j * 1024 + e + 1); });
  }
  return { k, told, cover };
}

/** Where, in squares of a metre, people walk by the map. */
function walked(plot: Plot, half: number): Uint8Array {
  const on = new Uint8Array(1024 * 1024);
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(footway|path|cycleway|pedestrian|bridleway)$/.test(String(s.props.class ?? '')) && s.props.subclass !== 'sidewalk') for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], m = Math.max(1, Math.ceil(Math.hypot(dx, dz) * 1.5));
    for (let e = 0; e <= m; e++) for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = Math.floor(p[i] + (dx * e) / m + half + u), j = Math.floor(p[i + 1] + (dz * e) / m + half + v);
      if (c >= 0 && j >= 0 && c < 1024 && j < 1024) on[j * 1024 + c] = 1;
    }
  }
  return on;
}

/** Pieces of one kind of ground (`soft`) of fewer than `most` cells, with paving along more than `share` of their edge, are paved too. */
export function scraps(k: Uint8Array, n: number, soft: (o: number) => boolean, most: number, share: number, done: (o: number) => void): void {
  const seen = new Uint8Array(n * n), heap: number[] = [];
  for (let o = n + 1; o < n * (n - 1) - 1; o++) if (!seen[o] && soft(o)) {
    heap.length = 0; heap.push(o); seen[o] = 1;
    let rim = 0, hard = 0;
    for (let i = 0; i < heap.length; i++) for (const q of [heap[i] - 1, heap[i] + 1, heap[i] - n, heap[i] + n]) {
      if (q < 0 || q >= n * n || seen[q]) continue;
      if (soft(q)) { seen[q] = 1; heap.push(q); } else { rim++; if (k[q] === PAVING || k[q] === COBBLE) hard++; }
    }
    if (heap.length < most && hard > share * rim) for (const q of heap) { k[q] = PAVING; done(q); }
  }
}

/** The squares from the `first` to before the `last`: the near one waits for its streets (`laid`), the others are made meanwhile (helper.ts). `begun_`: the near one as far as it goes without streets, if somebody has made that. */
export function ground(plot: Plot, layers: Shape[][], sats: (Seen | null)[], wet: (Uint8Array | null)[], laid: { n: number; of: Uint8Array } | null, houses: Roofs, first: number, last: number, begun_: Early | null = null): Grounds & { asides: { name: string; ask: Aside }[] } {
  const { lands, kit } = plot, earthen = EARTHEN.test(plot.kit.cc), red = iron(plot.frame.lat, plot.frame.lon), files: Files = {}, rings: Ring[] = [], classes: Uint8Array<ArrayBuffer>[] = [], asides: { name: string; ask: Aside }[] = [], low = begun_?.low ?? new Uint8Array(1024 * 1024), month = kit.month, lat = plot.frame.lat, up = -plot.sea, [ex, ez] = plot.frame.corner;
  // where houses stand, how thick
  const roof = houses.on, lies = begun_?.lies ?? lie(plot, sats[1], houses), { thick, dry, mown, yard } = lies;
  let built = 0;
  for (const v of roof) built += v;
  const city = plot.living === 'city', sandy = city && SANDY.test(plot.kit.cc);
  // (a terrace or a yard lies against its house: a paved patch out on a lawn is nobody's)
  const tidal = !!plot.shore?.level.some((v, o) => plot.shore!.wet[o] === 1 && Math.abs(v - plot.sea) < 1.2); // (by the sea a bank is rock or wall)

  for (let r = first; r < last; r++) {
    const l = lands[r], n = r === 0 ? 2048 : l.n, cell = (2 * l.half) / n, s = sats[r], f = n / l.n, { k, told, cover } = r === 0 && begun_ ? begun_ : begun(plot, r, layers[r], s, lies, low);
    if (r === 0 && yard && !dry && !earthen) {
      // (an old suburb is all crowns from above, and the coarse cover calls it a forest; under them lie lawns, and the trees stand as many as the satellite sees leaves, none of them on a sidewalk)
      const road = plot.living === 'suburb' && laid ? distance((o) => laid.of[(o >> 10) * 4096 + (o & 1023) * 2] !== 255, 1024, 1, 16) : null;
      for (let o = 0; o < k.length; o++) if (k[o] === SCRUB || k[o] === FOREST) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (told[o] ? k[o] === SCRUB && road && road[q] < 3 /* (bushes the map tells of do not lean over the walk) */ : yard[q] < mown || (road && road[q] < 14)) { k[o] = GRASS; low[q] = 254; } }
    }
    if (r === 0) for (let o = 0; o < k.length; o++) if (k[o] === GRASS && !told[o] && (cover[o] === PAVING + 1 || (yard && yard[(o >> 12) * 1024 + ((o & 2047) >> 1)] < mown))) low[(o >> 12) * 1024 + ((o & 2047) >> 1)] = 254;

    // ---- steep ground sheds its soil; snow lies where it was seen in a month cold enough
    const m = l.n, h = l.h, seen = !!s, bank = r === 0 && plot.shore && plot.living !== 'country' && !earthen && !dry && !tidal ? distance((o) => plot.shore!.wet[o] === 1, 1024, 1, 9) : null;
    // (which spot of the picture, and which point of the heights, a column lies on: four million cells ask)
    const columns = new Int32Array(n), points = new Int32Array(n), pixel = s ? (2 * s.half) / s.n : 1;
    for (let i = 0; i < n; i++) { const e = s ? Math.floor(((i + 0.5) * cell - l.half + s.half) / pixel) : -1; columns[i] = s && e >= 0 && e < s.n ? e * 3 : -1; points[i] = Math.min(m - 2, Math.max(1, Math.floor(i / f))); }
    for (let j = 0, o = 0; j < n; j++) for (let i = 0, was = -1, sl = 0, z = (j + 0.5) * cell - l.half, b = points[j], row = columns[j] < 0 ? -1 : columns[j] * s!.n; i < n; i++, o++) {
      const a = points[i], q = b * m + a, c = k[o], x = (i + 0.5) * cell - l.half;
      if (q !== was) { was = q; sl = Math.hypot(h[q + 1] - h[q - 1], h[q + m] - h[q - m]) / (2 * l.cell); }
      if (bank && bank[q] < 8 && bank[q] > 0 && sl > 0.4 && sl < 2.2 && c !== SAND) k[o] = GRASS; // (the bank of a town's river is grown over)
      else if (r === 0 && plot.wine && c === ROCK && sl < 1.6) k[o] = SCRUB; // (what the map calls a cliff between two vineyards is a bank a man high, with brambles on it)
      else if (sl > 0.62 && !BUILDS[c] && c !== SAND && c !== SNOW) {
        const g = seen ? green(s!, x, z) : 0.4, hold = (c === SOIL && told[o] ? 80 /* (a slope of vines is earth between low walls, too fine for the heights to tell) */ : r === 0 && plot.wine ? 74 /* (and the banks between two of them are grown over) */ : c === FOREST ? 52 : 38) + 9 * g + 7 * (lumps(x - ex, z - ez, Math.max(12, cell * 3)) - 0.5);
        if (sl > Math.tan((Math.min(hold, 84) * Math.PI) / 180)) k[o] = ROCK;
      } else if (c === PAVING && sl > 0.55) k[o] = SOIL;
      if (s) {
        const e = row < 0 || columns[i] < 0 ? -1 : row + columns[i], p0 = e < 0 ? -1 : s.rgb[e];
        if (p0 >= 0) {
          const p1 = s.rgb[e + 1], p2 = s.rgb[e + 2], lo = Math.min(p0, p1, p2), hi = Math.max(p0, p1, p2);
          if (lo > 0.3 && hi - lo < 0.08 && cover[o] !== PAVING + 1 && c !== ASPHALT && warmth(lat, month, h[q] + up) < 7) k[o] = SNOW;
          else if (k[o] === SNOW && lo < 0.22) k[o] = ROCK;
          // the map's cover is of one year and coarse: grass the satellite sees bare is bare
          else if (!told[o] && (k[o] === GRASS || k[o] === SCRUB) && r && hi > 0.24 && green(s, x, z) < 0.12) k[o] = lo > 0.24 ? SAND : SOIL;
        }
      } else if (k[o] === SNOW && warmth(lat, month, h[q] + up) > 8) k[o] = ROCK;
    }
    const w = wet[r];
    if (w) for (let b = 0, q = 0; b < m; b++) for (let c = 0; c < m; c++, q++) if (w[q]) for (let j = b * f; j < b * f + f; j++) k.fill(BED, j * n + c * f, j * n + c * f + f);
    if (r === 0 && laid) for (let o = 0; o < k.length; o++) if (laid.of[o] !== 255 && k[o] !== BED) { k[o] = laid.of[o]; const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (!k[o] || k[o] === GRASS) told[o] = 1; /* (a bed dug in a pavement stays one) */ if (k[o] === GRASS) low[q] = 254; else if (low[(o >> 12) * 1024 + ((o & 2047) >> 1)] === 254) low[(o >> 12) * 1024 + ((o & 2047) >> 1)] = 0; }
    if (r === 0 && laid && !earthen && !/^(US|CA|AU|NZ|ZA)$/.test(plot.kit.cc)) {
      // before a shop it is paved however far its windows stand back: a green strip along them is seen in no High Street
      const shops = shopfronts(plot), wall = distance((o) => roof[o] > 0, 1024, 1, 9), way = distance((o) => { const c = laid.of[(o >> 10) * 4096 + (o & 1023) * 2]; return c === ASPHALT || c === PAVING || c === COBBLE; }, 1024, 1, 9);
      for (let o = 0; o < k.length; o++) if ((k[o] === GRASS || k[o] === SOIL || k[o] === SCRUB) && !told[o]) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (wall[q] + way[q] < 10 && wall[q] < 9 && way[q] < 9 && shops((q & 1023) - 511.5, (q >> 10) - 511.5)) { k[o] = PAVING; low[q] = 0; } }
    }
    if (r === 0 && city && laid) {
      // nothing grows in the few steps between a street and the walls along it (a wood the map has there is the crowns of a park over the way)
      const far = earthen ? 42 : /^(US|CA|AU|NZ|ZA)$/.test(plot.kit.cc) ? 16 : 9, wall = distance((o) => roof[o] > 0, 1024, 1, far), way = distance((o) => { const c = laid.of[(o >> 10) * 4096 + (o & 1023) * 2]; return c === ASPHALT || c === PAVING || c === COBBLE; }, 1024, 1, far), paved = earthen && !plot.old ? forecourts(plot, thick, sandy && plot.kit.cc !== 'IN') : null;
      if (paved) for (let o = 0; o < k.length; o++) if (!told[o] && laid.of[o] === 255 && (k[o] === PAVING || k[o] === SOIL || k[o] === GRASS || k[o] === SCRUB)) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (paved[q]) { k[o] = PAVING; low[q] = 0; } else if (k[o] === PAVING) k[o] = SOIL; }
      for (let o = 0; o < k.length; o++) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); const tree = k[o] === FOREST, wide = tree ? 8 : 4; if (((k[o] === GRASS || k[o] === SOIL || k[o] === SCRUB) && !told[o] || tree) && (wall[q] < 1.2 || (wall[q] < wide && way[q] < wide && (!earthen || (paved ? paved[q] > 0 : thick[q] > 0.3))))) { k[o] = PAVING; low[q] = 0; } }
      // (in an old town of India or Morocco the shops go right to the street: what lies between is trodden hard, never a patch of waste ground)
      if (earthen && plot.old) for (let o = 0; o < k.length; o++) if ((k[o] === GRASS || k[o] === SOIL || k[o] === SCRUB) && !told[o]) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (wall[q] + way[q] < 13) { k[o] = PAVING; low[q] = 0; } }
      if (YARDS.test(plot.kit.cc)) {
        const yard = new Uint8Array(1024 * 1024);
        for (let q = 0; q < yard.length; q++) { const o = (q >> 10) * 4096 + (q & 1023) * 2, d = wall[q], e = way[q]; if (k[o] === PAVING && !told[o] && laid.of[o] === 255 && d > 2.3 && e < 12 && d + e > 5 && d + e < 14) yard[q] = 1; }
        // (a yard is one a cart could turn in: no scraps of tar among the backs of the houses)
        const deep = distance((q) => !yard[q], 1024, 1, 4), broad = distance((q) => deep[q] > 2.2, 1024, 1, 5);
        for (let o = 0; o < k.length; o++) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (broad[q] < 3.5 && wall[q] > 2.3 && k[o] === PAVING && !told[o] && laid.of[o] === 255) k[o] = ASPHALT; } // (right up to the walk: a scrap of paving left along it is laid as a ragged fringe)
      }
      // Where streets are wide nobody paves the whole way from the kerb to the wall: past the walk lies a planted bed, and before the shops a second walk, with a way across to each door.
      if (/^(US|CA|AU|NZ|ZA)$/.test(plot.kit.cc)) {
        const over = ways(plot), trade = (plot.map.place ?? []).flatMap((p) => (p.p[0] ? [p.p[0]] : [])), many = new Int8Array(64 * 64).fill(-1);
        // (not in an old downtown, shop beside shop: there it is walked on right up to the windows)
        const downtown = (q: number): boolean => { const a = (q & 1023) >> 4, b = q >> 14, i = b * 64 + a; if (many[i] < 0) { const x = a * 16 - 504, z = b * 16 - 504; let c = 0; for (const p of trade) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < 2300) c++; many[i] = c > 7 ? 1 : 0; } return many[i] === 1; };
        for (let o = 0; o < k.length; o++) if (k[o] === PAVING && !told[o] && laid.of[o] === 255 && !downtown((o >> 12) * 1024 + ((o & 2047) >> 1))) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1), d = wall[q], e = way[q]; if (d > 2.4 && e > 0.4 && d + e > 5.4 && !over[q]) k[o] = dry ? SOIL : GRASS; if (k[o] === GRASS) low[q] = 254; }
      }
      // (nor is a mountain village paved between its houses, close as they stand: there is grass up to the walls, and stone only on the ways and before the shops. Zermatt's slopes were poured gray)
      if (verdant(plot) && !dry) {
        const shops = shopfronts(plot);
        for (let o = 0; o < k.length; o++) if (k[o] === PAVING && !told[o] && laid.of[o] === 255) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1), d = wall[q], e = way[q]; if (d > 1.1 && e > 0.4 && d + e > 2.6 && !(d + e < 12 && shops((q & 1023) - 511.5, (q >> 10) - 511.5))) { k[o] = GRASS; low[q] = 254; } }
      }
      // nor does a wood go on as a strip between two pavements: only where it is over 4 m wide somewhere near is there earth for it
      const wood = (o: number): boolean => { const q = (o >> 10) * 4096 + (o & 1023) * 2; return k[q] === FOREST || k[q + 1] === FOREST || k[q + 2048] === FOREST || k[q + 2049] === FOREST; };
      const deep = distance((o) => !wood(o), 1024, 1, 4), broad = distance((o) => deep[o] > 2, 1024, 1, 5);
      for (let o = 0; o < k.length; o++) if (k[o] === FOREST) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (broad[q] > 3.5 && way[q] < 9) { k[o] = PAVING; low[q] = 0; } }
      // and where nobody sows lawns, what lies among shops and houses is walked, parked and swept on till it is bare and hard
      if (earthen) for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) if (k[o] === GRASS || k[o] === SCRUB || k[o] === FIELD) {
        const q = (o >> 12) * 1024 + ((o & 2047) >> 1);
        if (!told[o] && Math.min(wall[q], way[q]) < 40 && (!s || green(s, (i + 0.5) * cell - l.half, (j + 0.5) * cell - l.half) < 0.6)) { k[o] = SOIL; low[q] = 0; }
      }
    }
    // a scrap of green between pavement and wall, smaller than a room, is nobody's garden: it is a hole in the paving (and in an old town without lawns so is a plot in the middle of a square: Marrakech)
    if (r === 0 && city) {
      const most = earthen ? (plot.old ? 3600 : 260) : 140;
      scraps(k, n, (o) => (k[o] === GRASS || k[o] === SOIL || k[o] === SCRUB) && (!told[o] || (earthen && plot.old && k[o] === SOIL)), most, earthen ? 0.75 : 0.6, (q) => { low[(q >> 12) * 1024 + ((q & 2047) >> 1)] = 0; });
    }
    // nobody paves a bank: what lies too steep to walk on is earth, or the rock under it (but a walk that is in the map goes on over it: it broke off there, or lost a side)
    const trod = r === 0 && laid ? walked(plot, l.half) : null;
    if (r === 0) for (let j = 1; j < 1023; j++) for (let i = 1; i < 1023; i++) {
      const q = j * 1024 + i, sl = Math.hypot(h[q + 1] - h[q - 1], h[q + 1024] - h[q - 1024]) / 2;
      if (sl > 0.55 && !plot.shore?.firm?.[q]) for (const o of [j * 4096 + i * 2, j * 4096 + i * 2 + 1, j * 4096 + 2048 + i * 2, j * 4096 + 2049 + i * 2]) if (k[o] === PAVING && !(trod?.[q] && sl < 1.2 && laid!.of[o] === PAVING)) k[o] = sl > 0.95 && !(plot.shore && sl < 2.2) ? ROCK : earthen ? SOIL : GRASS;
    }
    if (r === 1 && plot.quayed) for (let o = 0; o < k.length; o++) if (plot.quayed[o] && k[o] !== ASPHALT && k[o] !== COBBLE && k[o] !== FOREST) k[o] = PAVING;
    const firm = r === 0 ? plot.shore?.firm : null;
    if (firm) for (let o = 0; o < k.length; o++) { const q = (o >> 12) * 1024 + ((o & 2047) >> 1); if (firm[q] && (k[o] === GRASS || k[o] === SOIL || k[o] === SCRUB || k[o] === BED || k[o] === SAND || k[o] === ROCK /* (steep only by the step of the quay itself) */) && !(k[o] === GRASS && told[o])) { k[o] = PAVING; low[q] = 0; } }
    if (r === 1) roads(plot, k, n, l.half);
    // (and so is what grass a metre beside a walk or a drive still has)
    if (r === 0 && yard) for (let o = 0; o < low.length; o++) if (low[o] === 0 && yard[o] < mown + 1) { const q = (o >> 10) * 4096 + (o & 1023) * 2; if (!told[q] && [q, q + 1, q + 2048, q + 2049].some((e) => k[e] === GRASS)) low[o] = 254; }
    if (r === 0) for (let o = 0; o < roof.length; o++) if (roof[o]) low[o] = 255;
    const vast = r === 1 && plot.wine; // (from space vines are shrubs or crops, and the map of a whole district leaves out all but its largest vineyards)
    if (vast) for (let o = 0; o < k.length; o++) if (!told[o] && (k[o] === SCRUB || k[o] === FIELD)) k[o] = SOIL;
    if (r === 0 && kit.doc.plants) sown(k, n, l.half, SOIL, GRASS, parcels(plot, plot.map.land_use ?? [], l.half), low);
    // (nor does tar lie by itself among the stones: the few steps of a drive between two paved places were a black patch no street led to)
    if (r === 0) scraps(k, n, (o) => k[o] === ASPHALT, 160, 0.85, () => {});
    classes[r] = k;
    files[`class${r}.gzb`] = r === 0 ? floored(k, roof) : k;
  }

  // ---- colours, together, so that a kind of ground is the same colour in all the squares
  // (the rock's beds are found on the middle square; whoever draws the near one is told of them)
  const pile = first <= 1 && last > 1 ? beds(plot.frame, lands[1], sats[1]) : null;
  for (let r = first; r < last; r++) {
    const l = lands[r], n = r === 0 ? 2048 : l.n;
    asides.push({ name: `colour${r}`, ask: { sum: 'colour', k: classes[r], n, cell: (2 * l.half) / n, half: l.half, s: sats[r] ?? null, kit: city && (earthen || red) && r < 2 ? { ...kit.ground.colour, trodden: red ? RED : EARTH } : kit.ground.colour, ring: r, corner: plot.frame.corner, beds: r < 2 ? pile : null, h: l.h, vines: r < 4 ? paintOf(plot, r === 1 && plot.wine ? [...quarters(l.half), ...layers[r]] : layers[r], l.half) : null } });
    const { file, min, max } = packed(l.h, l.n);
    files[`height${r}.gzb`] = file;
    if (r < 2) asides.push({ name: `sky${r}`, ask: { sum: 'sky', h: l.h as Float32Array<ArrayBuffer>, n: l.n, cell: l.cell, roof: r === 0 ? roof : null, tall: houses.tall } });
    rings[r] = { half: l.half, cx: 0, cz: 0, cell: l.cell, height: { file: `height${r}.gzb`, min, max, n: l.n }, colour: `colour${r}.webp`, classes: { file: `class${r}.gzb`, n }, sky: r < 2 ? `sky${r}.webp` : null };
  }
  const lines = pile && strip(pile, (i) => dice(Math.round(ex), Math.round(ez), i));
  return { files, rings, classes, low, asides, beds: pile, built: built / roof.length, column: pile && lines ? { file: lines.bin, doc: lines.doc, tall: pile.tall, told: pile.told } : null };
}

/** How high the houses round here stand, on the whole: for the shade in the streets. */
function tops(plot: Plot): number {
  const h = (plot.map.building ?? []).map((b) => Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2).filter((v) => v > 2).sort((a, b) => a - b);
  return h.length > 20 ? h[h.length >> 1] : plot.kit.kind === 'city' ? 14 : 7;
}

/** How green the country is on the whole, 0 to 1. */
function usual(s: Seen): number {
  const g: number[] = [], c = (2 * s.half) / s.n;
  for (let j = 7; j < s.n; j += 23) for (let i = 7; i < s.n; i += 23) if (s.rgb[(j * s.n + i) * 3] >= 0) g.push(green(s, (i + 0.5) * c - s.half, (j + 0.5) * c - s.half));
  return g.length ? g.sort((a, b) => a - b)[g.length >> 1] : 0.4;
}

const got: Rgb = [0, 0, 0];
export function spot(s: Seen, x: number, z: number): Rgb {
  const c = (2 * s.half) / s.n, i = Math.floor((x + s.half) / c), j = Math.floor((z + s.half) / c), o = (j * s.n + i) * 3;
  if (i < 0 || j < 0 || i >= s.n || j >= s.n) { got[0] = got[1] = got[2] = -1; return got; }
  got[0] = s.rgb[o]; got[1] = s.rgb[o + 1]; got[2] = s.rgb[o + 2];
  return got;
}
/** How green a spot was seen to be, 0 to 1. */
export function green(s: Seen, x: number, z: number): number {
  const [r, g, b] = spot(s, x, z), sum = r + g + b;
  return sum <= 0 ? 0.4 : Math.min(1, Math.max(0, ((2 * g - r - b) / sum + 0.02) / 0.22 + Math.max(0, 0.07 - (r + g) / 2) * 3.4));
}

/** The streets of the middle square, on its own cells: a share of each. */
function roads(plot: Plot, k: Uint8Array, n: number, half: number): void {
  const c = (2 * half) / n;
  for (const s of plot.map.segment ?? []) {
    const w = String(s.props.class ?? '');
    if (s.kind !== 2 || !STREETS.has(w)) continue;
    for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz);
      for (let t = 0; t < d; t += c * 0.8) { const a = Math.floor((p[i] + (dx * t) / d + half) / c), b = Math.floor((p[i + 1] + (dz * t) / d + half) / c); if (a >= 0 && b >= 0 && a < n && b < n && k[b * n + a] !== BED) k[b * n + a] = ASPHALT; }
    }
  }
}

const face = [0, 0, 0];
/** A cliff from above is mostly the woods over it and under it, and its own shade: what looks green or blue there is given the rock's own hue, as light as it was. */
function stony(c: number[], rock: ArrayLike<number>, least = 0): void {
  const [r, g, b] = c, sum = r + g + b, own = (rock[0] + rock[1] + rock[2]) / sum, much = Math.min(1, Math.max(least, ((Math.max(g, b) - r) / sum - 0.005) / 0.06));
  for (let i = 0; i < 3; i++) c[i] += (rock[i] / own - c[i]) * much;
}

/** sRGB bytes with a fourth of nothing, ready for a canvas. */
function colour(k: Uint8Array, n: number, cell: number, half: number, s: Seen | null, kit: Record<string, Rgb>, ring: number, [ex, ez]: readonly [number, number], pile: Beds | null, h: Float32Array, vines: Paint | null): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(n * n * 4), mean = ALBEDO.map((a, c): Rgb => kit[c] ?? a), light = new Float32Array(16).fill(0.1);
  let built = 0;
  if (s) {
    // what each kind of ground was seen as: the middle of the picture's points that are wholly of it
    const c = (2 * s.half) / s.n, lots: number[][][] = ALBEDO.map(() => [[], [], [], []]), inn = Math.min(half, s.half) - c, step = Math.max(1, Math.round((inn * 2) / c / 300));
    for (let j = 0; j < s.n; j += step) for (let i = 0; i < s.n; i += step) {
      const x = (i + 0.5) * c - s.half, z = (j + 0.5) * c - s.half, q = (j * s.n + i) * 3;
      if (Math.max(Math.abs(x), Math.abs(z)) > inn || s.rgb[q] < 0) continue;
      const cls = (a: number, b: number) => k[Math.min(n - 1, Math.max(0, Math.floor((z + b + half) / cell))) * n + Math.min(n - 1, Math.max(0, Math.floor((x + a + half) / cell)))], v = cls(0, 0), e = c * 0.5;
      if (cls(e, 0) !== v || cls(-e, 0) !== v || cls(0, e) !== v || cls(0, -e) !== v) continue;
      const L = lots[v];
      for (let a = 0; a < 3; a++) L[a].push(s.rgb[q + a]);
      L[3].push(s.rgb[q] * LUM[0] + s.rgb[q + 1] * LUM[1] + s.rgb[q + 2] * LUM[2]);
    }
    let laid = 0;
    for (let i = 0; i < k.length; i += 97) if (BUILT.has(k[i])) laid++;
    built = laid / (k.length / 97);
    // what streets, roofs and yards are together, as it saw them
    const hard = [...BUILT].map((v) => lots[v]).filter((L) => L[3].length > 11), many = hard.reduce((n, L) => n + L[3].length, 0), street = many ? [0, 1, 2].map((a) => hard.reduce((q, L) => q + L[a].reduce((p, w) => p + w, 0), 0) / many) : null;
    for (let v = 0; v < 16; v++) {
      const L = lots[v];
      if (L[3].length < 12) { light[v] = 0; continue; }
      // (what is built on is seen by its own colour near by; from a mile off a cell of it is street, kerb, car and shade together, as the satellite sees it)
      // (ten meters across, a dot over a lawn in town holds the drive, the roof and the car beside it too: there only the purest say what color grass is, or every garden comes out gray)
      if (LEAFY.has(v) && built > 0.08) {
        const pure = L[1].map((g, i) => [(g - L[2][i]) / (g + L[2][i] + 1e-4), i]).sort((p, q) => q[0] - p[0]).slice(0, Math.max(8, Math.round(L[1].length * Math.max(0.2, 1 - built * 2.5))));
        for (let a = 0; a < 4; a++) L[a] = pure.map(([, i]) => L[a][i]);
      }
      const mid = L.map((a) => a.sort((p, q) => p - q)[a.length >> 1]), trust = BUILT.has(v) ? (cell < 4 ? 0.35 : 0.75) : v === SAND ? 0.95 : 0.85, base = kit[v] && !BUILT.has(v) ? kit[v] : ALBEDO[v];
      // (and even those hold some of what is built round them: take that share out again, and give back the light it took)
      if (LEAFY.has(v) && built > 0.08 && street) {
        const share = Math.min(0.19, 0.75 * built), own = mid.slice(0, 3).map((a, i) => Math.max(0.2 * a, a - share * street[i])), up = mid[3] / Math.max(1e-3, own[0] * 0.3 + own[1] * 0.6 + own[2] * 0.1);
        for (let a = 0; a < 3; a++) mid[a] = Math.max(own[a] * up, a === 1 ? 0 : own[1] * up * (a ? 0.4 : 0.58));
      }
      // (a mown lawn in summer is a full green, and darker than what is paved: where a dot is never lawn alone, even its purest are pale mint: Levittown)
      if (v === GRASS && built > 0.08 && mid[1] > mid[0]) {
        const over = Math.min(1, 0.125 / Math.max(1e-3, mid[0] * 0.3 + mid[1] * 0.6 + mid[2] * 0.1));
        for (let a = 0; a < 3; a++) mid[a] *= over;
        mid[0] = Math.min(mid[0], 0.82 * mid[1]); mid[2] = Math.min(mid[2], 0.45 * mid[1]);
      }
      if (v === ROCK) stony(mid, base);
      if (v === SOIL && kit.trodden) stony(mid, kit.trodden, 0.7);
      light[v] = mid[3];
      if (v === SNOW || v === BED) continue;
      const grey = (mid[0] + mid[1] + mid[2]) / 3, was = BUILT.has(v) ? [grey * 1.01, grey, grey * 0.985] : mid;
      mean[v] = v === ASPHALT && cell < 8 ? (ALBEDO[v].map((a) => a * Math.min(1.35, Math.max(0.85, grey / 0.085))) as Rgb) : (base.map((b, a) => b * (1 - trust) + was[a] * trust) as Rgb);
    }
  }
  const curve = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) { const v = i / 4096; curve[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
  const fine = cell < 2, m_ = Math.round(Math.sqrt(h.length)), per = n / m_, bed = [0, 0, 0];
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const v = k[o], m = mean[v], x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half;
    let r = m[0], g = m[1], b = m[2];
    if (s && light[v] > 0 && !(BUILT.has(v) && fine) && Math.abs(x) < s.half && Math.abs(z) < s.half) {
      const u = Math.min(s.n - 1.001, Math.max(0, ((x + s.half) / (2 * s.half)) * s.n - 0.5)), w = Math.min(s.n - 1.001, Math.max(0, ((z + s.half) / (2 * s.half)) * s.n - 0.5)), a = u | 0, e = w | 0, p = u - a, t = w - e, q = (e * s.n + a) * 3, d = q + s.n * 3, S = s.rgb;
      if (S[q] >= 0 && S[q + 3] >= 0 && S[d] >= 0 && S[d + 3] >= 0) {
        const mix = (c: number) => (S[q + c] * (1 - p) + S[q + 3 + c] * p) * (1 - t) + (S[d + c] * (1 - p) + S[d + 3 + c] * p) * t, L = Math.max(1e-3, mix(0) * 0.3 + mix(1) * 0.6 + mix(2) * 0.1);
        let R = mix(0), G = mix(1), B = mix(2);
        if (v === SOIL && kit.trodden) { face[0] = R; face[1] = G; face[2] = B; stony(face, kit.trodden, 0.7); [R, G, B] = face; }
        if (v === ROCK) { face[0] = R; face[1] = G; face[2] = B; stony(face, m); [R, G, B] = face; }
        // (and of what is seen of each lawn there, how light it is, but its color only as far as that is a lawn's)
        if (built > 0.08 && LEAFY.has(v)) { const own = Math.min(1, Math.max(0, (G - B) / (G + B + 1e-4) / Math.max(0.02, (m[1] - m[2]) / (m[1] + m[2])))) ** 2, q2 = L / (m[0] * 0.3 + m[1] * 0.6 + m[2] * 0.1); R += (m[0] * q2 - R) * (1 - own); G += (m[1] * q2 - G) * (1 - own); B += (m[2] * q2 - B) * (1 - own); }
        if (v === SNOW) { const q2 = Math.min(1, Math.max(0.75, L / 0.24)); r = m[0] * q2; g = m[1] * q2; b = m[2] * q2; }
        else {
          const rel = L / light[v], lift = rel < 0.62 ? (0.62 - (0.62 - rel) * 0.3) / rel : rel > 1.7 ? (1.7 + (rel - 1.7) * 0.3) / rel : 1, ml = m[0] * 0.3 + m[1] * 0.6 + m[2] * 0.1, own = BUILT.has(v) ? 0.5 : fine ? 0.62 : 0.78, f = (lift / light[v]) * ml;
          r = r * (1 - own) + R * f * own; g = g * (1 - own) + G * f * own; b = b * (1 - own) + B * f * own;
        }
      }
    }
    if (pile && OPEN_LAND.has(v)) { // the beds, sharper than any satellite sees them, and without the shade it saw them in
      const a = Math.min(m_ - 2, Math.max(1, Math.floor(i / per))), e = Math.min(m_ - 2, Math.max(1, Math.floor(j / per))), q = e * m_ + a, much = worn(pile, x, per > 1 ? at(h, m_, half, x, z) : h[q], z, Math.hypot(h[q + 1] - h[q - 1], h[q + m_] - h[q - m_]) / (2 * cell * per), bed);
      r += (bed[0] - r) * much; g += (bed[1] - g) * much; b += (bed[2] - b) * much;
    }
    // nothing lies as even as a sum of tiles
    if (ring < 2) { const wob = 1 + (lumps(x - ex, z - ez, fine ? 6.5 : 40, 7) - 0.5) * (BUILT.has(v) ? 0.08 : 0.2) + (lumps(x - ex, z - ez, fine ? 1.7 : 17, 10) - 0.5) * (BUILT.has(v) ? 0.05 : 0.14); r *= wob; g *= wob; b *= wob; }
    const q = o * 4;
    out[q] = curve[Math.min(4096, Math.max(0, (r * 4096) | 0))]; out[q + 1] = curve[Math.min(4096, Math.max(0, (g * 4096) | 0))]; out[q + 2] = curve[Math.min(4096, Math.max(0, (b * 4096) | 0))]; out[q + 3] = 255;
  }
  if (vines) rowed(out, k, n, half, SOIL, vines);
  return out;
}

/** How much of the sky each spot sees, from the horizon in eight directions, on half as many points a side; houses stand in the way. */
function sky(h: Float32Array, n: number, cell: number, roof: Uint8Array | null, tall: number): Uint8ClampedArray<ArrayBuffer> {
  const m = n / 2, g = new Float32Array(m * m), c = cell * 2, reach = roof ? 80 : 40 * cell, steps = [...new Set(Array.from({ length: 7 }, (_, i) => Math.round(Math.max(2, reach / c) ** (i / 6))))];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const o = j * 2 * n + i * 2; g[j * m + i] = h[o] + (roof && roof[o] ? tall : 0); }
  const sum = new Float32Array(m * m), best = new Float32Array(m * m), D = 8;
  for (let d = 0; d < D; d++) {
    best.fill(0);
    const a = (d * 2 * Math.PI) / D, ux = Math.cos(a), uz = Math.sin(a);
    for (const s of steps) {
      const di = Math.round(ux * s), dj = Math.round(uz * s), far = 1 / (Math.hypot(di, dj) * c || 1);
      for (let j = 0; j < m; j++) { const q = Math.min(m - 1, Math.max(0, j + dj)) * m, o = j * m, i0 = Math.max(0, -di), i1 = Math.min(m, m - di); for (let i = i0; i < i1; i++) { const v = (g[q + i + di] - g[o + i]) * far; if (v > best[o + i]) best[o + i] = v; } }
    }
    for (let o = 0; o < sum.length; o++) sum[o] += 1 / (1 + best[o] * best[o]);
  }
  const out = new Uint8ClampedArray(m * m * 4);
  for (let o = 0; o < sum.length; o++) { const v = (sum[o] / D) * 255; out[o * 4] = out[o * 4 + 1] = out[o * 4 + 2] = v; out[o * 4 + 3] = 255; }
  return out;
}
export type GroundDoc = Pick<WorldDoc, 'rings'>;

/** Every square runs out on the next coarser one's surface: on a cliff the two lie tens of metres apart, and one saw the sky between them. */
export function join(lands: Plot['lands'], from = lands.length - 2, wide = 2.5): void {
  for (let r = from; r >= 0; r--) {
    const { h, n, half, cell } = lands[r], o = lands[r + 1], band = Math.min(n >> 2, Math.ceil((wide * o.cell) / cell));
    const under = (x: number, z: number): number => {
      const u = Math.min(o.n - 1.001, Math.max(0, (x + o.half) / o.cell - 0.5)), v = Math.min(o.n - 1.001, Math.max(0, (z + o.half) / o.cell - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * o.n + i;
      return (o.h[q] * (1 - a) + o.h[q + 1] * a) * (1 - b) + (o.h[q + o.n] * (1 - a) + o.h[q + o.n + 1] * a) * b;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const e = Math.min(i, j, n - 1 - i, n - 1 - j);
      if (e >= band) { if (i === band) i = n - 1 - band; continue; }
      const t = Math.max(0, (e - 1) / band), w = t * t * (3 - 2 * t), q = j * n + i;
      h[q] = h[q] * w + under((i + 0.5) * cell - half, (j + 0.5) * cell - half) * (1 - w);
    }
  }
}
