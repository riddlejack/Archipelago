// THE DRAFT, from a latitude and longitude to a whole world: what is fetched, in which order the parts are made, and the world.json that holds
// them together. Runs in a worker (maker.ts) and gives back files, which index.ts turns into addresses for the page.
import { lent } from './shelf';
import type { CrushDoc } from '../crush';
import { unhoused } from './bridges';
import { bastions } from './ramparts';
import { summits } from './summits';
import { Decks } from '../decks';
import { carless } from './carless';
import { doubtful } from './doubt';
import { famous, lookedAt } from './greats';
import { FIRST, follow as filled, greats, seated } from './great/find';
import { listed } from './great/known';
import { learn } from './great/learn';
import { type Made as Standing, cleared, handmade, instead, roadway, stood } from './made';
import { SHOWN, known, recall } from './moots-known';
import { pinned } from './proven';
import { BUSTLE, crowds, greeting, type Crowds } from './crowds';
import type { Coming, WorldDoc } from '../load';
import { crossings, EACH } from './afield';
import { measured, risen } from './rise';
import { sun, moon } from '../astro';
import { drivesLeft } from '../left';
import { Frame } from './frame';
import type { Top } from './maker';
import { beaches } from './beach';
import { ASPHALT, BED, COBBLE, EARTHEN, FOREST, LAWNED, LAWNS, PAVING, SANDY, SOIL, bared, bareRings, floored, ground, housed, join, outside } from './ground';
import { framing } from './framing';
import { outdoors } from './outside';
import { oneCourt } from './pitches';
import { ASKED, lined } from './lines';
import { infill } from './infill';
import { embank, embankAfield } from './quays';
import type { Lend } from './helper';
import { RINGS, byNow, dice, overland, ready as readyMap, survey, told, turn, type Files, type Kit, type Living, type Plot, type Shape, wiresOf } from './plot';
import { worded } from './laid';
import { arks } from './arks';
import { roads } from './roads';
import { enter, registers, REGISTERS, type Known, type Stuff } from './registers';
import { attest, evidence } from './evidence';
import { asSeen, clad, supposing } from './looks';
import { skyline, towers } from './towers';
import { tongued, windowed } from './trade-words';
import { trams } from './trams';
import { json, Missing } from '../ask';
import { bare, doorsteps, unspanned } from './bare';
import type { Close } from './heights';
import { paper, type Paper } from './paper';
import { pack, packed } from './parcel';
import { vines, wine as vinous } from './vineyards';
import { spiky, whole } from './raster';
import { below, hidden, vista, mountains } from './vistas';
import { follow, sink, type Sunk } from './sink';
import { lidded, water } from './water';
import { yards } from './yards';

export type PartName = 'heights' | 'map' | 'colour' | 'ground' | 'houses' | 'roads' | 'trees' | 'water';
export interface Step { part: PartName; done: number; say?: string; /** what the place is called, once that is known */ name?: string }
/** What the place has in common with its neighbours, and which state of the library that names files of. */
export interface Common extends Omit<Coming, 'files'> { lib: string; whole: string[] | null }
export interface Made { files: Files; doc: WorldDoc; /** which state of the library it names files of */ lib: string; /** the pictures that come whole; null: all of them */ whole: string[] | null; took: Record<string, number> }
interface KitRow { id: string; at: [number, number]; cc: string; rc: string; eco: number; biome: number; kind: string; month: number; tz?: string }
interface Table { step: number; north: number; west: number; rows: number[][] }
/** What grows there is told by one kit (`cells`), how people build and live by another, as thickly as they do on the spot itself. */
interface KitIndex { kits: KitRow[]; /** old towns with a face of their own: kit, latitude, longitude, kilometres round it, and a 1 where it is only the middle of a big city */ old?: [number, number, number, number, number?][]; /** where there is always a crowd (photocopy/crush.py) */ crowds?: Crowds; /** which state of the library's files goes with them */ lib?: string; /** which of its pictures have no half (photocopy/kits.py `halves`) */ whole?: string[]; /** the files that at least half of all kits name */ most?: string[]; /** what colours walls have: photocopy/hues.py */ hues?: Record<string, [number, [string, number][]]>; cells: Table; city?: Table; suburb?: Table; country?: Table }

type Hour = Pick<WorldDoc, 'time' | 'sun' | 'moon'>;
/** Where sun and moon stand at that moment, as a world's papers tell it. */
function hourOf(row: KitRow, ms: number, lat: number, lon: number): Hour {
  const s = sun(lat, lon, ms), m = moon(lat, lon, ms);
  return { time: { utc: new Date(ms).toISOString(), offset_h: offset(row.tz, ms, lon), ...(row.tz ? { zone: row.tz } : {}) }, sun: { alt: +s.alt.toFixed(3), az: +s.az.toFixed(3) }, moon: { alt: +m.alt.toFixed(2), az: +m.az.toFixed(2), lit: +m.lit.toFixed(3) } };
}
const noonOf = (month: number, lon: number): number => Date.UTC(new Date().getUTCFullYear() - (new Date().getUTCMonth() + 1 > month ? 0 : 1), month - 1, 12, 12) - lon * 240000;
/** The afternoon after that noon, the sun some way down. */
function sinking(lat: number, lon: number, noon: number): number {
  const aim = Math.min(38, sun(lat, lon, noon).alt * 0.72);
  let ms = noon;
  while (sun(lat, lon, ms).alt > aim && ms < noon + 9 * 3.6e6) ms += 6e5;
  return ms;
}
const afternoon = (row: KitRow, month: number, lat: number, lon: number): Hour => hourOf(row, sinking(lat, lon, noonOf(month, lon)), lat, lon);
/** A fair day of the kit's month, as it usually looks there. */
function fairDay(kit: Kit): WorldDoc['weather'] {
  const air = (kit.doc.folk as { air?: { feels: number; wind: number } } | undefined)?.air, T = air?.feels ?? 20, fair = kit.sky ?? { rh: 48, low: 14, mid: 6, high: 22, base: 1500 };
  return { temperature_2m: T, cloud_cover: Math.min(100, fair.low + fair.mid + fair.high * 0.5), relative_humidity_2m: fair.rh, dew_point_2m: T - fair.base / 125, cloud_cover_low: fair.low, cloud_cover_mid: fair.mid, cloud_cover_high: fair.high, precipitation: 0, snowfall: 0, snow_depth: 0, wind_speed_10m: air?.wind ?? 3, wind_direction_10m: 250, cloud_base: fair.base, mixed_layer: fair.base } as unknown as WorldDoc['weather'];
}

/** How far out houses and streets are fetched whole, metres. */
const REACH = 1800;
/** and out to which they are blocks: the edge of the middle square, past which the ground itself stands at the height of its roofs (../yonder.ts) */
const AFIELD = 4090;
const NEAR = ['water', 'land', 'land_use', 'land_cover', 'infrastructure'], FAR = ['water', 'land', 'land_use', 'land_cover'];

let index: Promise<KitIndex> | null = null;

const indexed = (data: string): Promise<KitIndex> => (index ??= json<KitIndex>(`${data}kits/index.json`).catch((e) => { index = null; throw e instanceof Missing ? new Error('This copy of the site has no building kits yet, so it can\u2019t draw places.') : e; }));
/** Before anybody has chosen a place, or while somebody looks at one: what every draft asks first, one question after another. Nothing depends on it.
 *  `lend`: this is most likely the place (they have rested on it): its map, heights and colours are fetched as well, so that a draft asked for a moment later finds them here or on the way. */
export async function ready(data: string, at: { lat: number; lon: number } | null, lend: Lend | null = null, half = false): Promise<void> {
  const frame = at ? new Frame(at.lat, at.lon) : undefined;
  if (!at) void indexed(data).then((all) => common(data, all, half)).catch(() => undefined);
  if (at && lend && soon?.key !== keyOf(at.lat, at.lon)) { halves = half; soon = gather(data, at.lat, at.lon, lend); }
  await Promise.all([indexed(data).then((all) => at && open(data, find(all, all.cells, at.lat, at.lon, false))), readyMap(frame)]);
}

/** Pavements, gravel, lawn, the trees of half the world: what most places are made of, some five megabytes that are the same for all of them (two in the small pictures). A few at a time while the globe
 *  turns, into the browser's own store; a draft that begins has the line to itself. */
async function common(data: string, all: KitIndex, half: boolean): Promise<void> {
  await new Promise((f) => setTimeout(f, 4000));
  const full = half && all.whole ? new Set(all.whole) : null;
  await few((all.most ?? []).map((n) => () => (making ? Promise.resolve() : fetch(lent(data, n, all.lib ?? '', full), { priority: 'low' }).then((q) => q.arrayBuffer()).catch(() => null))), 3);
}
let making = false;

const keyOf = (lat: number, lon: number): string => `${lat} ${lon}`;
/** How far out shops have their own names. */
const trade = (): number => (halves ? 300 : 620);
/** Everything a draft fetches of its place, each asked for at once. `hears`: who is told how far the heights are. */
function gather(data: string, lat: number, lon: number, lend: Lend) {
  const frame = new Frame(lat, lon), rows = indexed(data).then((all) => find(all, all.cells, lat, lon, false)), hears = { step: (_done: number): void => undefined };
  let nearby!: (c: Close) => void;
  const close = new Promise<Close>((f) => { nearby = f; }); // (the two near squares, before the wide ones)
  const thrifty = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const all = {
    key: keyOf(lat, lon), frame, rows, hears, thrifty,
    // (small, and everything waits for it: which country this is. Asked for after the rest it came last of all, half a second behind the heights)
    called: names(frame).catch(() => ({}) as Awaited<ReturnType<typeof names>>),
    roofs: survey(frame, 'buildings', ['building', 'building_part'], REACH, 14, false, REACH),
    rising: (thrifty ? Promise.resolve(null) : risen(data, frame, REACH)).catch((e) => { console.warn('draft: no measured heights', e); return null; }),
    // (what somebody has measured or seen here, where anybody gathered it: evidence.ts)
    told: thrifty ? Promise.resolve(null) : evidence(data, lat, lon),
    beyond: towers(data, frame, REACH).catch(() => []),
    // (what people built by hand for the shared world, near or on the horizon: the Eiffel Tower)
    handmade: (thrifty ? Promise.resolve([]) : handmade(data, frame, REACH)).catch((e) => { console.warn('draft: nothing made by hand', e); return []; }),
    // (which of its houses are great buildings, and how old: a few kilobytes)
    great: listed(data, frame, REACH).catch(() => []),
    outer: thrifty ? null : lend('outer', { lat, lon, to: AFIELD }).catch(() => undefined),
    segments: survey(frame, 'transportation', ['segment'], REACH, 14, false, REACH).then((v) => worded(frame, v, data, REACH)),
    base: survey(frame, 'base', NEAR, REACH, 13, false, REACH),
    // (who is in which house: forty thousand entries in the middle of a city, so somebody else reads them, and works that out; helper.ts)
    trade: lend('trade', { lat, lon, far: trade(), thrifty: !!thrifty }).catch(() => undefined),
    // (its houses' years and walls, where the country tells)
    entries: rows.then(({ cc }) => (thrifty || halves ? [] : registers(frame, cc))).catch((e) => { console.warn('draft: no register', e); return []; }),
    mid: survey(frame, 'base', FAR, 4200, 12),
    heights: lend('heights', { lat, lon }, (d, c) => { if (c) nearby(c); hears.step(d); }), close,
    colours: rows.then(({ month }) => lend('colours', { lat, lon, month })).catch(() => null),
    toward: rows.then(({ month }) => lend('toward', { lat, lon, month })).catch(() => null),
  };
  // (how people live there is known once its houses are in, and then its kit must be fetched: thirty kilobytes for each way of living, asked for now)
  if (!thrifty) void indexed(data).then((i) => { for (const t of [i.city, i.suburb, i.country]) if (t) void open(data, find(i, t, lat, lon)).catch(() => undefined); }).catch(() => undefined);
  for (const p of [all.roofs, all.segments, all.base, all.mid, all.heights, all.rows]) p.catch(() => undefined); // (whoever waits for it hears of it)
  return all;
}
/** ... of a place that nobody has asked for yet, but most likely will */
let soon: ReturnType<typeof gather> | null = null;

/** So many at a time. */
async function few(jobs: (() => Promise<unknown>)[], n: number): Promise<void> { await Promise.all(Array.from({ length: n }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); })); }

/** Degrees from a kit's own place. */
const away = (k: KitRow, lat: number, lon: number): number => Math.hypot(k.at[0] - lat, (k.at[1] - lon) * Math.cos((lat * Math.PI) / 180));
const oldTown = ({ old = [] }: KitIndex, lat: number, lon: number) => old.find(([, la, lo, km]) => Math.hypot(la - lat, (lo - lon) * Math.cos((lat * Math.PI) / 180)) * 111.2 < km);
/** The row of the kit of a spot in one table: photocopy/kits.py's `find`. An old town with a face of its own comes first, where the question is how people live. */
function find(all: KitIndex, c: Table, lat: number, lon: number, lived = true): KitRow {
  const { kits } = all, own = lived && oldTown(all, lat, lon);
  if (own) return kits[own[0]];
  const line = c.rows[Math.min(Math.floor((c.north - lat) / c.step), c.rows.length - 1)];
  let j = Math.floor(((((lon - c.west) % 360) + 360) % 360) / c.step);
  for (let i = 0; i < line.length; i += 2) { j -= line[i + 1]; if (j < 0) return kits[line[i]]; }
  return kits[line[line.length - 2]];
}
const open = (data: string, row: KitRow): Promise<Kit> => json<Kit>(`${data}kits/${row.id}.json`);
/** For phones and slow lines: whether the pictures are to come in half their size. */
let halves = false;
const wholes = async (): Promise<Set<string> | null> => { const w = halves ? (await index!).whole : null; return w ? new Set(w) : null; };
/** All the pictures and shapes a kit names will be wanted by the page: they may as well be on their way while the rest is made. */
const send = (data: string, kit: unknown): void => { void Promise.all([index!, wholes()]).then(([{ lib = '' }, whole]) => few([...new Set(JSON.stringify(kit).match(/[\w-]+(?:\.[\w-]+)*\.(?:gzb|webp)(?=")/g))].map((n) => () => fetch(lent(data, n, lib, whole), { priority: 'low' }).then((q) => q.arrayBuffer()).catch(() => null)), 8)); };

const VILLAS = /^(FR|BE|LU|NL|DE|AT|CH|DK|SE|NO|FI)$/;
/** The share of the homes round the spot that stand wall to wall with another one. */
function joined(buildings: Shape[]): number {
  const near = buildings.filter((b) => b.layer === 'building' && b.kind === 3 && Math.hypot(b.p[0][0], b.p[0][1]) < 380).map((b) => b.p[0]), whose = new Map<number, number>();
  // (each metre of a wall says whose it is, and -1 where two claim it)
  const walk = (r: ArrayLike<number>, see: (key: number) => void): void => {
    for (let k = 0; k < r.length; k += 2) {
      const j = (k + 2) % r.length, dx = r[j] - r[k], dz = r[j + 1] - r[k + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz)));
      for (let t = 0; t < n; t++) see(Math.round(r[k] + (dx * t) / n) * 8192 + Math.round(r[k + 1] + (dz * t) / n));
    }
  };
  near.forEach((r, i) => walk(r, (key) => { const w = whose.get(key); whose.set(key, w === undefined || w === i ? i : -1); }));
  let homes = 0, held = 0;
  for (const r of near) {
    const a = Math.abs(turn(r)) / 2;
    if (a < 45 || a > 480) continue;
    let all = 0, both = 0;
    walk(r, (key) => { all++; if (whose.get(key) === -1) both++; });
    homes++; if (both > 0.12 * all) held++;
  }
  return homes ? held / homes : 1;
}
/** The Czech register of buildings writes one floor where nobody counted, and does so for most of old Prague. Where many houses have one floor and the others
 *  three and more, that one says nothing, and such a house is made as high as those round it. */
function uncounted(all: Shape[]): void {
  const near = all.filter((b) => b.kind === 3 && b.p[0] && Number(b.props.num_floors) > 0 && Math.hypot(b.p[0][0], b.p[0][1]) < 600 && Math.abs(turn(b.p[0])) > 120);
  const more = near.map((b) => Number(b.props.num_floors)).filter((n) => n > 1).sort((p, q) => p - q);
  if (more.length < 20 || more[more.length >> 1] < 3 || near.length - more.length < 0.2 * near.length) return;
  for (const b of all) if (Number(b.props.num_floors) === 1 && !Number(b.props.height) && b.p[0] && Math.abs(turn(b.p[0])) > 120) delete b.props.num_floors;
}

/** What a photo shows of a house stands before all that is told of it. */
function seenIn(tops: Top[], all: Shape[], frame: Frame): void {
  for (const t of tops) {
    const [x, z] = frame.plan(t.lat, t.lon);
    let best: Shape | null = null, off = 0.8;
    for (const s of all) {
      if (s.kind !== 3 || !s.p[0] || Math.abs(s.p[0][0] - x) > 1 || Math.abs(s.p[0][1] - z) > 1) continue;
      const d = Math.hypot(s.p[0][0] - x, s.p[0][1] - z) + Math.abs(Math.abs(turn(s.p[0])) / 2 / t.area - 1);
      if (d < off) { off = d; best = s; }
    }
    if (best) { const low = Number(best.props.min_height) || 0; delete best.props['@measured']; best.props.height = t.high + low; best.props.num_floors = Math.max(1, Math.round(t.high / 3.3)); if (t.move && !best.props.has_parts) { const [e, s] = t.move; best.p = best.p.map((r) => r.map((v, i) => v + (i % 2 ? s : e))); } }
  }
}

/** How people live on the spot, by how much of the ground is under roofs there and in the country round it. */
function living(buildings: Shape[], cc: string): Living {
  let near = 0, wide = 0, homes = 0, n = 0, core = 0, large = 0, high = 0, tall = 0;
  for (const b of buildings) if (b.layer === 'building' && b.kind === 3) {
    const d = Math.hypot(b.p[0][0], b.p[0][1]), a = Math.abs(turn(b.p[0])) / 2;
    if (d < 350) { near += a / 384845; n++; if (a < 480) homes += a / 384845; }
    if (d < 1200) { wide += a / 4523893; if (Number(b.props.height) > 11 || Number(b.props.num_floors) > 3) tall += a / 4523893; }
    if (d < 200) { core += a / 125664; if (a > 480) large += a / 125664; if (Number(b.props.height) > 9 || Number(b.props.num_floors) > 2) high += a / 125664; }
  }
  // (the middle of a town, though homes on lawns begin three streets on: Berkeley)
  if (core > 0.3 && large > 0.6 * core && high > 0.45 * core && wide > 0.05) return 'city';
  // (a great park in the midst of a city of flats is no suburb: round the Eiffel Tower stood villas behind board fences)
  if (near > 0.02 && wide > 0.18 && tall > 0.45 * wide) return 'city';
  // (houses with ground all round them, however close the lots: Boise, Seattle, Chicago's bungalows, Los Angeles. No town of terraces is like that)
  if (near > 0.03 && near < 0.4 && wide > 0.12 && homes > 0.4 * near && LAWNS.test(cc) && joined(buildings) < 0.3) return 'suburb';
  // (a house to itself or one of a pair, in the midst of miles of the same; terraces stand closer, and shops and halls are larger)
  if (near > 0.03 && near < 0.28 && wide > 0.12 && n < 1150 && homes > 0.6 * near && LAWNS.test(cc)) return 'suburb';
  // (and on the continent, where a small town's streets would pass for one by that: nearly all of the roofs are small, and it goes on for miles)
  if (near > 0.03 && near < 0.3 && wide > 0.12 && homes > 0.75 * near && VILLAS.test(cc)) return 'suburb';
  // (south of the Mediterranean and over most of Asia and Africa a town is houses wall to wall as far as it goes: a gap in it is a wadi or a market ground, no suburb)
  if (near > 0.07 && wide > 0.15 && !LAWNS.test(cc) && !VILLAS.test(cc)) return 'city';
  return near > 0.2 && wide > 0.05 ? 'city' : near > 0.03 && wide > 0.045 ? 'suburb' : wide > 0.16 ? 'city' : 'country';
}
/** What is said of the land and not of the people, in a kit's papers. */
/** what the ditches behind the houses of a big city are called */
const DITCH = /estero|\bcanal|\bkali\b|nal(l)?ah?\b|nullah|drain|khal\b/i;
/** The best four of many places to stand. From some it takes a few steps on or back, where a trunk or low leaves were right before one's eyes; and no one
 *  wall may fill the picture. */
function chosen(views: NonNullable<WorldDoc['views']>, every: number[][], plot: Plot, { walls, sight, flank, closes, stuck }: ReturnType<typeof framing>, busy: CrushDoc[], rocks: ReturnType<typeof mountains>): (signs: readonly number[]) => { views: NonNullable<WorldDoc['views']>; /** the first of them is a street with shops and people in it */ lively: boolean } {
  const posts = (plot.map.infrastructure ?? []).filter((q) => q.kind === 1 && /^(street_lamp|utility_pole|power_pole|traffic_signals|flagpole)$/.test(String(q.props.class))).map((q) => q.p[0]);
  const lanes = (plot.map.segment ?? []).filter((q) => q.kind === 2 && /^(trunk|primary|secondary|tertiary|residential|unclassified)/.test(String(q.props.class))).flatMap((q) => q.p);
  const stand = (v: (typeof views)[0], still = false) => {
    const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
    // (one steps 34 m at the most, and what is meant below stands less than eleven before one)
    const poles = posts.filter(([x, z]) => Math.hypot(x - v.x, z - v.z) < 60);
    // (no tree farther off than 26 m counts, and one steps 18 m on at the most and is then moved on by 16)
    const trunks = every.filter((q) => Math.hypot(q[0] - v.x, q[1] - v.z) < 64);
    // (lowest boughs that come into the top of the picture less than four metres off: each of their leaves is as big as a head there)
    const low = (s: number): number => trunks.reduce((most, [x, z, , r, h]) => { const foot = 0.22 * h, d = (foot - 1.62) / 0.47; return foot < 3.5 && h > 5 ? Math.max(most, Math.hypot(v.x + ux * (s + Math.max(d, 0.6)) - x, v.z + uz * (s + Math.max(d, 0.6)) - z) < 0.85 * r ? 0.3 : 0) : most; }, 0);
    // how much of the picture trunks take, and low crowns one stands in
    const shut = (s: number): number => trunks.reduce((sum, [x, z, w, r, h]) => {
      const dx = x - v.x - ux * s, dz = z - v.z - uz * s, f = dx * ux + dz * uz, d = Math.hypot(dx, dz);
      // (a crown that hangs before the middle of the street hides all of it, from farther off too)
      const hung = f > 1 && d < 26 ? 0.8 * Math.max(0, Math.min(1, (r - Math.abs(dx * uz - dz * ux)) / f - 0.1)) : 0;
      // (and what of a crown is in the picture close by: a conifer at its edge took a quarter of it)
      const wide = Math.max(0, Math.min(f * 0.92, dx * -uz + dz * ux + r) - Math.max(-f * 0.92, dx * -uz + dz * ux - r)) / (1.84 * f), tall = Math.max(0, Math.min(0.52, (h - 1.62) / f) - Math.max(-0.52, (0.3 * h - 1.62) / f)) / 1.04;
      sum += f > 0.5 && d < 15 ? 2.4 * Math.max(0, 0.75 * wide * tall - 0.05) : 0;
      return d > 14 ? sum + hung : sum + hung + (f > 0.2 && Math.abs(dx * uz - dz * ux) < 0.75 * f + w ? Math.max(0, (2 * w + 0.12) / f - 0.05) : 0) + (Math.hypot(dx - ux * 1.5, dz - uz * 1.5) < r + 1 ? Math.max(0, Math.min(1, (13 - h) / 5)) : 0) + (d < 0.7 ? 1 : 0);
    }, low(s) + 1.2 * Math.max(0, hidden(plot, trunks, v.x + ux * s, v.z + uz * s, v.yaw, 20) - 0.35));
    // (not off the quay)
    const drowned = (s: number): boolean => !!plot.shore?.wet[Math.floor(v.z + uz * s + 512) * 1024 + Math.floor(v.x + ux * s + 512)] || plot.ground(v.x + ux * s, v.z + uz * s) < v.y - 1.62 - 0.4 - Math.abs(s) * 0.25;
    // (nor out into the street that crosses this one)
    const over = lanes.flatMap((p) => { const out: [number, number, number, number][] = []; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1]; if (Math.hypot(p[i] - v.x, p[i + 1] - v.z) < Math.hypot(dx, dz) + 24 && Math.abs(dx * uz - dz * ux) > 0.5 * Math.hypot(dx, dz)) out.push([p[i], p[i + 1], dx, dz]); } return out; });
    const strayed = (s: number): boolean => s !== 0 && over.some(([x, z, dx, dz]) => { const px = v.x + ux * s - x, pz = v.z + uz * s - z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(px - dx * t, pz - dz * t) < 4.8; });
    // (a lamp post three steps before the middle cuts the picture in two)
    const cut = (s: number): number => poles.reduce((sum, [x, z]) => { const dx = x - v.x - ux * s, dz = z - v.z - uz * s, f = dx * ux + dz * uz; return f > -0.5 && f < 11 ? sum + (0.9 * Math.max(0, 1 - Math.abs(dx * uz - dz * ux) / (0.6 * Math.max(f, 1)))) / Math.max(1.5, f) : sum; }, 0);
    // (nor does a young tree stand there, right before the houses one came to see)
    const sapling = (s: number): number => trunks.reduce((sum, [x, z, , r, h]) => { const dx = x - v.x - ux * s, dz = z - v.z - uz * s, f = dx * ux + dz * uz; return f > 1 && f < 15 && r < 2.5 && h < 9 ? sum + 2.2 * Math.max(0, 1 - Math.abs(dx * uz - dz * ux) / (0.36 * f)) / Math.max(4, f) : sum; }, 0);
    const leaves = (s: number): number => shut(s) + cut(s) + sapling(s), spoilt = (s: number, by = leaves(s)): number => by + 4 * walls({ ...v, x: v.x + ux * s, z: v.z + uz * s });
    let best = 0, least = spoilt(0);
    for (let i = 2; i <= 36 && least > 0.03 && !still; i++) {
      const s = (i % 2 ? -0.25 : 0.5) * i;
      if (drowned(s) || strayed(s)) continue;
      const by = leaves(s);
      if (by + Math.abs(s) * 0.004 >= least - 0.02) continue; // (no wall makes it better)
      const q = spoilt(s, by) + Math.abs(s) * 0.004;
      if (q < least - 0.02 && !stuck(v, s)) { least = q; best = s; }
    }
    const at = (s: number): typeof v => { const x = v.x + ux * s, z = v.z + uz * s; return s ? { ...v, x: +x.toFixed(2), z: +z.toFixed(2), y: +(plot.ground(x, z) + 1.62).toFixed(2) } : v; };
    return { v: at(best), least, on: (s: number) => (drowned(best + s) || strayed(best + s) || stuck(v, best + s) ? null : { v: at(best + s), least: spoilt(best + s) }) };
  };
  // (and nobody starts in the bed of a river that runs beside a street)
  const S = plot.shore, sunk = (v: { x: number; z: number; y: number }): boolean => { const o = Math.floor(v.z + 512) * 1024 + Math.floor(v.x + 512); return !!S?.wet[o] && v.y - 1.62 < S.level[o]; }, dry = views.filter((v) => !sunk(v));
  // (a street that has won before a judge is stood in at the very spot: a tree more or less in the day's satellite picture, and one stood twenty meters on or in another street)
  const pins = pinned(plot.frame).flatMap((p) => {
    const off = (v: (typeof views)[0]) => { const d = Math.abs(((v.yaw - p.yaw + 540) % 360) - 180); return Math.hypot(v.x - p.x, v.z - p.z) + (d > 90 ? 12 : 0) + (Math.min(d, 180 - d) > 30 ? 60 : 0); }, near = views.filter((v) => off(v) < 120).sort((a, b) => off(a) - off(b))[0] ?? (p.name ? views[0] : undefined); // (it lends its name: the street's)
    if (!near) return [];
    const v = { ...near, ...p, y: +(plot.ground(p.x, p.z) + 1.62).toFixed(2) }, q = stand(v, true);
    // (houses on the map move by a step or two from one release to the next: then one stands as near as there is room)
    for (const s of q.least < 0.8 && !sunk(v) ? [0] : [2, -2, 4, -4, 6, -6, 9, -9, 12, -12]) { const o = s ? q.on(s) : q; if (o && o.least < 0.8 && !sunk(o.v)) return [{ ...q, ...o }]; }
    return [];
  });
  const held = (dry.length ? dry : views).map((v) => stand(v)).filter((q, _, all) => !sunk(q.v) || all.every((p) => sunk(p.v)));
  return (signs) => {
    // (and where people throng there is more to see than in an empty street)
    const life = (v: { x: number; z: number; yaw: number }): number => Math.max(0, ...busy.map((c) => {
      const [a, b, e = a, f = b] = c.at, dx = e - a, dz = f - b, t = Math.max(0, Math.min(1, ((v.x - a) * dx + (v.z - b) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(v.x - a - dx * t, v.z - b - dz * t) >= c.r + 5) return 0;
      // (they do not help a view that turns its back on them)
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 4));
      let ahead = 0;
      for (let i = 0; i <= n; i++) { const x = a + (dx * i) / n - v.x, z = b + (dz * i) / n - v.z, far = x * ux + z * uz; if (far > 5 && far < 60 && Math.abs(x * uz - z * ux) < 0.8 * far + c.r * 0.5) ahead++; }
      return 1.4 * Math.min(1, c.walk / 0.3) * Math.min(1, 0.15 + ahead / 4);
    }));
    // what drives and parks 15 to 60 metres ahead, by the streets that lie there
    const drives = (plot.map.segment ?? []).flatMap((s) => { const c = s.kind !== 2 ? 0 : /^(trunk|primary|secondary|tertiary)/.test(String(s.props.class)) ? 1 : /^(residential|unclassified)/.test(String(s.props.class)) ? 0.4 : 0; return c ? s.p.map((p) => ({ c, p })) : []; });
    const cars = (v: { x: number; z: number; yaw: number }): number => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180);
      let n = 0;
      for (const { c, p } of drives) for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz), m = Math.ceil(L / 4);
        if (Math.hypot(p[i] - v.x, p[i + 1] - v.z) > L + 66) continue;
        for (let k = 0; k < m; k++) { const t = (k + 0.5) / m, x = p[i] + dx * t - v.x, z = p[i + 1] + dz * t - v.z, f = x * ux + z * uz; if (f > 15 && f < 60 && Math.abs(x * uz - z * ux) < 0.46 * f) n += (c * L) / m / 45; }
      }
      return Math.min(1.6, n);
    };
    // (nobody stands on the island between two carriageways, among its poles)
    const island = (v: { x: number; z: number; yaw: number }): boolean => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), on = [0, 0];
      for (const { p } of drives) for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
        if (Math.hypot(p[i] - v.x, p[i + 1] - v.z) > L + 40 || Math.abs(dx * uz - dz * ux) > 0.3 * L) continue;
        for (let d = 1; d < L; d += 3) { const x = p[i] + (dx * d) / L - v.x, z = p[i + 1] + (dz * d) / L - v.z, f = x * ux + z * uz, e = z * ux - x * uz; if (f > -4 && f < 34 && Math.abs(e) > 1.5 && Math.abs(e) < 15) on[e < 0 ? 0 : 1]++; }
      }
      return on[0] > 5 && on[1] > 5;
    };
    // (nor at a corner with a street across one's feet: it is all tar there, and whatever drives by hides the rest)
    const crossed = (v: { x: number; z: number; yaw: number }): boolean => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180);
      return drives.some(({ p }) => { for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], turn = dx * uz - dz * ux, e = (p[i] - v.x) * uz - (p[i + 1] - v.z) * ux, t = -e / turn;
        if (Math.abs(turn) < 0.7 * Math.hypot(dx, dz) || t < 0 || t > 1) continue;
        const f = (p[i] + dx * t - v.x) * ux + (p[i + 1] + dz * t - v.z) * uz;
        if (f > -4 && f < 13) return true;
      } return false; });
    };
    // What greets a visitor is shops, people and cars 15 to 60 metres off in the middle of the picture, with houses on both sides, in the sun; and what sends them away is
    // a blank wall near by and empty paving. A lane without shops never comes before a street that has them. (The weights choose what blind judges chose in twelve towns.)
    // (and a crown right where the street goes on hides what one came to see)
    const crowns = (v: { x: number; z: number; yaw: number }): number => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), cut = new Uint8Array(20);
      for (const [x, z, , r] of every) { const dx = x - v.x, dz = z - v.z, f = dx * ux + dz * uz, e = -dx * uz + dz * ux; if (f > 13 && f < 60 && r > 1) for (let k = Math.max(0, Math.ceil(((e - r) / f / 0.19) * 10 + 9.5)); k < 20 && k <= ((e + r) / f / 0.19) * 10 + 9.5; k++) cut[k] = 1; }
      return cut.reduce((n, q) => n + q, 0) / 20;
    };
    // (and the houses that only stand in this part of the world: gables of timber, black boards, painted iron)
    const homes = plot.living === 'suburb' && LAWNED.test(plot.kit.cc), across = homes ? 28 : 16; // (behind their lawns)
    const known = (v: { x: number; z: number; yaw: number }): number => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180);
      let n = 0;
      for (let i = 0; i < signs.length; i += 2) { const dx = signs[i] - v.x, dz = signs[i + 1] - v.z, f = dx * ux + dz * uz; if (f > 7 && f < 55 && Math.abs(dx * uz - dz * ux) < Math.min(across, 0.9 * f + 3)) n += f < 32 ? 1 : 0.35; }
      return Math.min(1, n / (homes ? 2 : 4));
    };
    // (and a town on canals is known by them: Amsterdam, Bruges, Venice; in Manila and Lagos they are the backs of the houses)
    const canals = (plot.map.water ?? []).filter((s) => s.props.class === 'canal' || s.props.subtype === 'canal').flatMap((s) => s.p), ditches = /^(PH|ID|MY|LK)$/.test(plot.kit.cc) || EARTHEN.test(plot.kit.cc) || BUSTLE.test(plot.kit.cc), moored = (v: { x: number; z: number; name?: string }): boolean => !!v.name?.startsWith('Beside ') && ((ditches && DITCH.test(v.name)) || canals.some((p) => { for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((v.x - p[i]) * dx + (v.z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(v.x - p[i] - dx * t, v.z - p[i + 1] - dz * t) < 25) return true; } return false; }));
    // (nor before the crest of a rise: paving fills the picture, and the street goes on behind it)
    const crest = (v: { x: number; z: number; yaw: number }): number => {
      const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), eye = plot.ground(v.x, v.z) + 1.6;
      let top = -9, n = 0;
      for (let f = 4; f < 62; f += 2) { const a = (plot.ground(v.x + ux * f, v.z + uz * f) - eye) / f; if (f > 18 && a < top - 0.004) n++; top = Math.max(top, a); }
      return n / 22;
    };
    const shopping = held.some((q) => sight(q.v).street > 0.15), // (where the streets have names one without is an alley; in Japan and India most have none)
      named = plot.living !== 'country' && held.filter((q) => q.v.name !== 'Along the road').length > 0.6 * held.length;
    const alp = (v: { x: number; z: number; yaw: number }): number => (rocks ? Math.max(...rocks.from(v.x, v.z).map((g) => g.worth * Math.max(0, 1 - Math.abs(((g.yaw - v.yaw + 540) % 360) - 180) / 26))) : 0); // (a street with the great mountain at its end is the one people take home)
    const seen = (v: Parameters<typeof sight>[0], life: number): number => {
      const s = sight(v);
      // (a shop or two on the main road are not what an American suburb is; a whole street of them may be)
      return 4 * Math.min(0.5, s.built) + (homes && s.street < 0.25 ? 1 : 5) * Math.min(0.35, s.shops) - 3.4 * Math.max(0, s.shade - 0.5) - (life ? 0 : 0.4) - (life > 1.2 && s.street > 0.5 && !cars(v) ? 0 /* (a street of shops that belongs to people on foot) */ : life ? 3.5 * Math.max(0, s.bare - 0.5) : 2.5 * Math.max(0, s.bare - 0.55))
        + (homes && s.street < 0.25 ? 1 : 4) * Math.min(0.3, s.street) + 0.7 * cars(v) * Math.min(1, s.built / 0.2) - 3.5 * Math.max(0, s.blank - 0.05) - 28 * Math.max(0, s.most - 0.13 - (plot.old ? 0.09 * Math.max(0, flank(v) * 2 - 1) : 0)) /* (one long front is a wall, however many shops are in it) */ - (shopping ? 0.8 * Math.max(0, 1 - s.street / 0.1) : 0) - 2 * Math.max(0, crowns(v) - 0.35)
        // (houses along one side only are the edge of a car park or an apron: seven of eight views that lost to an older one did so by that. And a street with a church or a tower at its end beats the same street without)
        - (homes || plot.living === 'country' ? 0 : (plot.old && !moored(v) ? 4.5 * Math.max(0, 0.85 - flank(v)) : 3.2 * Math.max(0, 0.62 - flank(v))) + (plot.old && life < 1 ? 8 * Math.max(0, s.bare - 0.7) * Math.max(0, 0.6 - flank(v)) /* (an old town is its lanes, not the empty middle of its square) */ : 0)) + 4 * alp(v) + 1.5 * closes(v) * Math.max(0, Math.min(1, (s.built - 0.1) / 0.12)) + 2.2 * known(v) - (island(v) ? 2 : 0) - (homes ? 0 : 5 * Math.max(0, s.square - 0.3)) /* (a wall right across a square, handsome as it is) */ - (homes ? 0 : (plot.old ? 1 : 3) * Math.max(0, 1 - s.deep / 42)) + (plot.old && s.bare > 0.7 ? 0.9 * Math.min(1, s.street / 0.4) * Math.max(0, flank(v) - 0.7) / 0.3 : 0) /* (a lane of shops paved from wall to wall is what one came for) */ - 2.5 * crest(v) - (crossed(v) ? 1.5 : 0) - (named && v.name === 'Along the road' ? 1 : 0) + (s.street > 0.2 && s.shops > 0.1 && MARKET.test(v.name ?? '') ? 0.6 : 0);
    };
    const worth = (q: { v: (typeof views)[0]; least: number }): number => { const l = sight(q.v).street > 0.35 ? Math.max(0.95, life(q.v)) : life(q.v); /* (people come wherever the first views look along shops: greeting in crowds.ts) */ return (q.v.score ?? 0) - 3 * q.least + l + seen(q.v, l) + (moored(q.v) ? (ditches ? -6 /* (ahead of nothing but bare walls: how near it comes hangs on the day of the satellite's picture) */ : 1.8 * Math.min(1, sight(q.v).built / 0.18)) : 0); };
    const ranked = held.map((q) => ({ ...q, worth: worth(q) })).sort((a, b) => b.worth - a.worth);
    // (with a wall at one's shoulder one turns a little to the other side)
    for (const [i, q] of ranked.entries()) if (i < 12 && q.least > 0.12) for (const turn of [-9, 9]) { const p = stand({ ...q.v, yaw: +((q.v.yaw + turn + 360) % 360).toFixed(1) }), w = worth(p) - 0.12; if (w > ranked[i].worth) ranked[i] = { ...p, worth: w }; }
    // (a street often starts with two blind walls and empty paving, and its shops a dozen steps on)
    const all = ranked.map((q, i) => {
      if (i < 14) for (const s of [4, 8, 12, 16]) { const p = q.on(s), w = p ? worth(p) - 0.03 * s : -99; if (p && w > q.worth + 0.15) q = { ...q, ...p, worth: w }; }
      return q;
    }).sort((a, b) => b.worth - a.worth);
    // (where one canal follows on another the town is known by them, and the best quay comes before its best street)
    const quays = all.filter((q) => moored(q.v)), quay = !ditches && quays.length > 3 ? quays.find((q) => q.least < 0.2 && q.worth > 7) : undefined;
    if (quay) all.unshift(...all.splice(all.indexOf(quay), 1));
    all.unshift(...pins.map((q) => ({ ...q, worth: 6 + worth(q) })).sort((a, b) => b.worth - a.worth));
    const got: typeof all = [], off = (q: (typeof all)[0], m: number) => got.every((g) => Math.hypot(g.v.x - q.v.x, g.v.z - q.v.z) > m);
    for (const q of all) if (got.length < 4 && off(q, 45) && got.every((g) => g.v.name !== q.v.name)) got.push(q);
    for (const q of all) if (got.length < 3 && off(q, 45)) got.push(q);
    // (whoever comes to a town on the water is shown it)
    const wet = (q: (typeof all)[0]): boolean => q.v.name.startsWith('Beside '), shore = all.find((q) => wet(q) && off(q, 20) && !(ditches && moored(q.v)));
    if (shore && got.length > 1 && !got.some(wet)) got.splice(1, got.length > 3 ? 1 : 0, shore);
    return { views: got.map((q) => q.v), lively: !!got[0] && got[0].worth > 7.4 && life(got[0].v) > 0.9 };
  };
}
/** Streets whose own name says that this is where the town goes shopping. (The commuter's way beside one is as wide and as full of shops on the map, and nobody takes its picture.) */
const MARKET = /商店街|商店会|銀座通|仲見世|步行街|步行區|老街|夜市|시장|로데오|\b(high|main) (street|st)\b|\b(bazaa?r|souk|souq|suq|market|mercado|mercato|marché|marktstra(ß|ss)e|çarşı|pasar)\b/i;

/** What grows there; on the bare ground of a city people walk, and little comes up. */
function trodden(kit: Kit, how: Living, built: number): NonNullable<Kit['doc']['plants']> {
  let p = kit.doc.plants!;
  // the beach of a town is raked and walked on: nothing of what grows on the open coast comes up between the parasols
  if ((how !== 'country' || built > 0.04) && !SANDY.test(kit.cc)) {
    const beach = <T extends { per: Record<string, number> }>(l: T[]): T[] => l.map((s) => ({ ...s, per: Object.fromEntries(Object.entries(s.per).filter(([c]) => c !== '5')) }));
    p = { ...p, bushes: beach(p.bushes), flowers: beach(p.flowers) };
  }
  // and the grass between a village's houses is cut for hay or grazed: heather, bilberry and juniper stand on the heath above, not in it
  if (how !== 'country' || built > 0.02) p = { ...p, bushes: p.bushes.map((s) => (/^(heather|dwarf|krummholz|gorse)$/.test(s.form) && s.per['1'] ? { ...s, per: { ...s.per, 1: s.per['1'] * 0.05 } } : s)) };
  // nor does what is wild outside: no cactus stands between a street and its shops
  const tame = <T extends { per: Record<string, number> }>(l: T[], lawn: number): T[] => l.map((s) => ({ ...s, per: Object.fromEntries(Object.entries(s.per).filter(([c]) => c !== '0' && c !== '7').map(([c, v]) => [c, c === '1' ? v * lawn : v])) }));
  return kit.kind === 'city' ? { ...p, bushes: tame(p.bushes, 0.25), flowers: tame(p.flowers, 0.6), sward: p.sward.map((r, k) => (k === 0 || k === 7 ? [r[0], r[1] * (EARTHEN.test(kit.cc) ? 0.06 : 0.2), ...r.slice(2)] : r)) } : p;
}
/** The animals of the land round it, but for what never comes between houses: no deer grazes on a city's square. */
function tamed(kit: Kit, how: Living, built: number): Kit['doc']['life'] {
  const l = kit.doc.life as { species: { name: string; plan: string; size: number }[] };
  // (by the spot itself too: the pastures of a region end where its towns begin)
  const kind = how !== 'country' ? how : built > 0.06 && kit.kind !== 'city' ? 'suburb' : kit.kind;
  if (kind !== 'city' && kind !== 'suburb') return kit.doc.life;
  // deer do come to the lawns of an American suburb; elsewhere a town by day has its squirrels, cats, dogs and monkeys, and a fallow deer on the grass by Pisa's cathedral is a mistake
  const lawns = kind === 'suburb' && LAWNED.test(kit.cc) ? 1.25 : 0.3;
  return { ...l, species: l.species.filter((s) => s.plan !== 'beast' || s.size < lawns || /\bdog$|macaque/.test(s.name) || (kit.cc === 'IN' && /^zebu/.test(s.name))) } as Kit['doc']['life'];
}
const OF_LAND = ['plants', 'floor', 'life', 'flora', 'materials'] as const, LAND = new Set(['species', 'plants', 'animals', 'wild', 'grass', 'undergrowth', 'ground materials']);
/** The kit of a spot: how houses, streets and people are there, with what grows there, out of one kit or two. */
async function kitOf(data: string, lat: number, lon: number, land: KitRow, built: Promise<Shape[]>, within: Promise<string | undefined>): Promise<{ kit: Kit; row: KitRow; how: Living }> {
  const all = await index!, wild = open(data, land).then((k) => { send(data, [...OF_LAND.map((q) => k.doc[q]), k.trees]); return k; }), how = living(await built, land.cc), table = all[how]; let row = table ? find(all, table, lat, lon) : land;
  // (a city's own cabs, livery and share of motorbikes end with the city: Nashik has its kit from Mumbai, and not a black taxi)
  const quiet = carless(lat, lon), known = (k: Kit): Kit => (k.beyond && Math.hypot(k.at[0] - lat, (k.at[1] - lon) * Math.cos((lat * Math.PI) / 180)) > (how === 'suburb' && /^(US|CA)$/.test(k.cc) ? 0.12 /* (no yellow cab before the lawns of Levittown) */ : 0.45) ? { ...k, doc: { ...k.doc, traffic: { ...k.doc.traffic!, ...k.beyond } } } : k);
  // (nor does a cab cruise past lawns in America: one is called for, and two in a row before Levittown's houses were New York)
  // (and the family car of South Asia is a small hatchback: the long van of an American family, dark as most are, stood for a hearse in Nashik; and what carries goods there is a van the size of a car, no American pickup. Whose rickshaws are yellow and black: Maharashtra, Goa, Kerala)
  const called = (k: Kit): Kit => {
    const t = k.doc.traffic, us = how === 'suburb' && /^(US|CA)$/.test(k.cc), south = /^(IN|PK|BD|NP|LK)$/.test(k.cc);
    if (!t?.bodies) return k;
    // (the pickups and the great black SUVs there are to draw are America's: two in front made Melbourne and Buenos Aires look like Texas. Elsewhere people drive the small ones)
    if (!south && !/^(US|CA|MX|AE|SA|QA|KW|BH|OM)$/.test(k.cc)) {
      const slim = (b: typeof t.bodies): typeof t.bodies => { const { pickup = 0, suv = 0, ...rest } = b as Record<string, number>; if (/^pe-(cusco|arequipa)-old/.test(k.id)) delete rest.rickshaw; /* (mototaxis are kept out of the middle of both) */ return { ...rest, pickup: 0.12 * pickup, suv: 0.2 * suv, suv_small: (rest.suv_small ?? 0) + 0.8 * suv + 0.3 * pickup, hatch: (rest.hatch ?? 0) + 0.58 * pickup } as typeof t.bodies; };
      return { ...k, doc: { ...k.doc, traffic: { ...t, bodies: slim(t.bodies), bodies_open: slim(t.bodies_open) } } };
    }
    if (!us && !south) return k;
    const less = (b: typeof t.bodies): typeof t.bodies => { const { taxi = 0, minivan = 0, pickup = 0, ...rest } = b as Record<string, number>; return (us ? { ...rest, minivan, pickup } : { ...rest, taxi, hatch: (rest.hatch ?? 0) + minivan, rickshaw: (rest.rickshaw ?? 0) * 1.5 /* (seldom out of sight in a town's middle) */, keivan: (rest.keivan ?? 0) + pickup }) as typeof t.bodies; };
    return { ...k, doc: { ...k.doc, traffic: { ...t, bodies: less(t.bodies), bodies_open: less(t.bodies_open), ...(us && t.colours ? { colours: { ...t.colours, yellow: 0 } } : {}) /* (a yellow saloon at the curb is taken for a cab) */, ...(/^IN-(MH|GA|KL)$/.test(k.rc) && t.livery ? { livery: { ...t.livery, rickshaw: [[1, 'black', 'yellow']] } } : {}) } } };
  };
  const afield = (k: Kit): Kit => { const o = called(known(k)); return quiet ? { ...o, doc: { ...o.doc, traffic: { ...o.doc.traffic!, ...quiet } } } : o; };
  if (row.id === land.id) { const kit = afield(await wild); send(data, kit); return { kit, row, how }; }
  let [town, nature] = await Promise.all([open(data, row).then(afield), wild]);
  // (an old town may be built as those of the country next door are, but its people, roads and signs are its own: Riga's houses are Gdansk's)
  const cc = row.cc === land.cc ? row.cc : await within, next = cc && cc !== row.cc && table ? [find(all, table, lat, lon, false), land].find((k) => k.cc === cc) : undefined;
  if (next) { const own = next.id === land.id ? nature : await open(data, next).then(afield); town = { ...town, cc: own.cc, rc: own.rc, place: own.place, beyond: own.beyond, shops: own.shops, doc: { ...town.doc, roads: own.doc.roads, traffic: own.doc.traffic, folk: own.doc.folk } }; row = { ...row, tz: next.tz }; }
  const far = (k: KitRow) => Math.hypot(k.at[0] - lat, (k.at[1] - lon) * Math.cos((lat * Math.PI) / 180));
  // who lives here is told by the nearer of the two, when the town's lies in another part of the country: nobody in Bali dresses as in Surabaya
  const kin = land.cc === row.cc && land.rc !== row.rc && far(land) < 0.5 * far(row) && town.doc.folk ? nature.doc.folk?.kin : undefined, home: Kit = kin ? { ...town, doc: { ...town.doc, folk: { ...town.doc.folk!, kin } } } : town;
  // the same woods, or as near: one kit will do, and there is less to fetch
  if (row.eco === land.eco || (row.biome === land.biome && far(row) < 1.5 * far(land) + 1)) { send(data, home); return { kit: { ...home, month: land.month, biome: land.biome, line: (await wild).line }, row, how }; }
  const kit: Kit = {
    ...home, month: land.month, biome: land.biome, line: nature.line, doc: { ...home.doc, ...Object.fromEntries(OF_LAND.map((q) => [q, nature.doc[q]])) }, trees: nature.trees, rock: nature.rock, ground: nature.ground,
    receipt: [...home.receipt.filter((r) => !LAND.has(r.part)), ...nature.receipt.filter((r) => LAND.has(r.part))], credits: [...home.credits, ...nature.credits.filter((c) => !home.credits.some((q) => q.name === c.name))],
  };
  send(data, kit);
  return { kit, row, how };
}

/** The colours people wrote down for walls near here, or in the country where nobody did that near here. */
function seenWalls(all: KitIndex, lat: number, lon: number, cc: string): Kit['hues'] {
  const near = all.hues?.[`${Math.floor(lat / 2) * 2},${Math.floor(lon / 2) * 2}`], got = near ?? all.hues?.[cc];
  return got && { pot: got[1], weight: Math.min(0.7, got[0] / (got[0] + 700)), wide: !near, of: got[0] };
}

/** What people call the spot, off the map: its part of town, and its town. In English where there is such a name. */
export async function names(frame: Frame): Promise<{ part?: string; town?: string; /** the country, by its two letters */ cc?: string; /** the state or province, as in US-CO */ rc?: string }> {
  const all = (await survey(frame, 'divisions', ['division'], 9000, 12)).map(({ props: q, p }) => {
    const of = (s: unknown) => { try { return JSON.parse(String(s)) as Record<string, never>; } catch { return {}; } }, n = of(q.names) as { primary?: string; common?: Record<string, string> };
    return { name: n.common?.en ?? n.primary ?? '', sort: String(q.subtype), local: (of(q.local_type) as { en?: string }).en ?? '', d: Math.hypot(p[0][0], p[0][1]), much: Number(q['@prominence'] ?? 0), known: !!q.wikidata, counted: !!q.population, cc: String(q.country ?? ''), rc: String(q.region ?? '') };
  }).filter((q) => q.name && q.name.length < 40), beside = [...all].sort((a, b) => a.d - b.d).find((q) => /^[A-Z]{2}$/.test(q.cc));
  const town = all.filter((q) => q.sort === 'locality' && q.d < 1200 + q.much * 110).sort((a, b) => a.d / (4 + a.much) ** 1.7 - b.d / (4 + b.much) ** 1.7)[0];
  // A part of town is one that people elsewhere have heard of too: the map is full of housing estates, blocks and squares. Of two, the larger
  // one is meant. Near a town's own middle it is just the town, and a "Town Centre" could be anywhere.
  const near = (q: (typeof all)[0]): number => q.d * ({ macrohood: 0.45, microhood: 1.35 }[q.sort] ?? 1) * (q.counted ? 0.8 : 1);
  const part = all.filter((q) => /hood$/.test(q.sort) && (q.known || q.sort === 'macrohood') && !/square|block/.test(q.local) && !/\d|board|ward$|arrondissement/i.test(q.name)
    && !/^(alt|innen)stadt$|^stadtmitte$|^(town |city |old )?cent(re|er|ro|rum)( ville)?$|^centre-ville$|^zentrum$|^(downtown|uptown|old town)$/i.test(q.name) && near(q) < 1000).sort((a, b) => near(a) - near(b))[0];
  return { part: part && !(town && town.d < near(part)) ? part.name.split('/')[0] : undefined, town: town?.name, ...(({ cc, rc }) => ({ cc, rc: cc && rc?.startsWith(`${cc}-`) ? rc : undefined }))(town?.d < 3000 && town.cc ? town : beside ?? { cc: undefined, rc: undefined }) };
}

/** Whether any of a thing lies so near the spot. */
/** What was drawn for the nearest houses of which only the map speaks, told as photos would tell it: as many as there are photos, and sixty where there are none. */
function unpictured(houses: Shape[], seen: number): number[][] {
  const near = houses.filter((b) => b.props['@odds'] && !b.props['@looks'] && b.p[0]).map((b) => {
    const r = b.p[0]; let a = 0, x = 0, z = 0;
    for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) { a += r[j] * r[k + 1] - r[k] * r[j + 1]; x += (2 * r[k]) / r.length; z += (2 * r[k + 1]) / r.length; }
    return { x, z, area: Math.abs(a) / 2, seed: Math.floor(dice(b.id) * 4294967296) | 0, year: Number(b.props['@year']) || 0, stuff: b.props['@stuff'] as Stuff | undefined, odds: String(b.props['@odds']).split(' ').map(Number) };
  }).filter((h) => h.area > 40).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z)).slice(0, Math.max(60, seen));
  return supposing(near).flatMap((s) => (s ? [asSeen(s)] : []));
}
function meets(s: Shape, r: number): boolean {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of s.p) for (let i = 0; i < p.length; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < z0) z0 = p[i + 1]; if (p[i + 1] > z1) z1 = p[i + 1]; }
  return x0 < r && x1 > -r && z0 < r && z1 > -r;
}
const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export async function make(lat: number, lon: number, o: { data: string; /** the library's pictures in half their size */ half?: boolean; name?: string; stories?: { title: string; text: string; lat: number; lon: number }[]; /** has a part done beside the rest */ lend: Lend; /** heights that were read off a photo */ tops?: Top[]; /** the same, where the photo is still being looked at: the houses wait for it, and all else is made meanwhile */ later?: Promise<Top[]>; /** how many have nothing to do just then */ free?: () => number; /** told as soon as it is known */ kit?: (c: Common) => void; /** its ground, its water and its sky as soon as they are there: a world with `lies` in its papers (load.ts), to be put up while the rest is still being made */ lies?: (m: Omit<Made, 'took'>) => void; /** and then piece by piece what that lacks, each as soon as it is there */ piece?: (m: Omit<Made, 'took'>) => void; /** plain blocks on bare ground, piece by piece as the maps come in (paper.ts) */ paper?: (p: Paper) => void }, step: (s: Step) => void): Promise<Made> {
  halves = !!o.half; making = true;
  const early = soon?.key === keyOf(lat, lon) ? soon : null;
  soon = null;
  // (if the line failed that one, it is asked for anew)
  const failed = early && (await Promise.race([Promise.all([early.roofs, early.segments, early.base, early.mid, early.heights]).then(() => false, () => true), new Promise<boolean>((f) => setTimeout(f, 0, false))]));
  const fetched = early && !failed ? early : gather(o.data, lat, lon, o.lend), { frame, rows, rising, beyond, outer } = fetched;
  const t0 = performance.now(), took: Record<string, number> = {}, mark = (w: string) => { took[w] = Math.round(performance.now() - t0); };
  const called = fetched.called.then((n) => { step({ part: 'map', done: 0, name: [n.part, n.town].filter(Boolean).join(', ') || undefined }); mark('called'); return n; });
  let maps = 0;
  fetched.hears.step = (d) => step({ part: 'heights', done: d * 0.98 });
  const asked = (p: Promise<Shape[]>): Promise<Shape[]> => p.then((v) => { step({ part: 'map', done: ++maps / 5 }); return v; });
  const roofs = asked(fetched.roofs), kitting = rows.then((row) => kitOf(o.data, lat, lon, row, roofs, called.then((n) => n.cc)));
  const surveys = Promise.all([roofs, asked(fetched.segments), asked(fetched.base), asked(fetched.mid)]);
  void fetched.close.then(() => mark('close'));
  const looking = fetched.colours.then((s) => { mark('sat'); step({ part: 'colour', done: 1, say: s ? `Sentinel-2, ${new Date(s.from[0]).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}` : 'Colors of the region' }); return s; });
  // (what lies past the middle square, a third of all there is to fetch, somebody else sees to: when the near map is in, for nothing near the spot waits for it. A quick line has room for it before: in a small town it is what comes last)
  const half_ = Promise.any([fetched.roofs, fetched.segments, fetched.base, fetched.mid]).then(() => { if (performance.now() - t0 > 1200) return new Promise<never>(() => undefined); return undefined; });
  void Promise.all([rows, Promise.race([surveys, half_])]).then(([{ month }]) => o.lend('beyond', { lat, lon, month })).catch(() => null);
  const surveyed = fetched.heights;
  // (the paper is out long before the copy knows its houses, but what is known of their heights by then goes into it: a photo can't be laid on a street that is a floor high.
  // On a copy of what the map says, for the houses themselves are gone through later and in another order)
  const stated = async (): Promise<Shape[]> => {
    const [all, row] = await Promise.all([roofs, rows]), own = all.map((s) => ({ ...s, props: { ...s.props } })), close = own.filter((b) => b.layer === 'building' && b.kind === 3 && b.p[0] && Math.hypot(b.p[0][0], b.p[0][1]) < 400);
    if (row.cc === 'CZ') uncounted(own);
    if (o.tops) seenIn(o.tops, own, frame);
    if (close.filter((b) => !Number(b.props.height) && !Number(b.props.num_floors)).length < 0.3 * close.length) return own;
    const seen = await Promise.race([rising, new Promise<null>((f) => setTimeout(f, 1500, null))]);
    if (seen) measured(own, seen);
    return own;
  };
  if (o.paper) paper({ close: fetched.close, ground: surveyed, houses: stated(), far: beyond, map: surveys.then(([, streets, near, mid]) => ({ near: [...near, ...streets], mid })) }, REACH, o.lend, o.paper);
  const [{ kit, row, how }, H, [buildings, segments, base, mid]] = await Promise.all([
    kitting.then(async (k) => {
      const { facing, materials } = k.kit.doc as unknown as WorldDoc, none = { list: [] }, { lib = '', whole = null } = await index!;
      o.kit?.({ facing: facing ?? none, materials: materials ?? none, trees: k.kit.trees.library as unknown as Coming['trees'], city: k.how === 'city', life: { cc: k.kit.cc, folk: k.kit.doc.folk as WorldDoc['folk'], traffic: k.kit.doc.traffic as WorldDoc['traffic'] }, eve: { anchor: { lat, lon, elevation: 0, precise: true }, place: { country: '', cc: k.kit.cc }, weather: fairDay(k.kit), grows: [...new Set(k.kit.trees.kinds.map((q) => q.kind))].sort((p, q) => p - q), lies: RINGS.slice(1).map(({ half }) => ({ cx: 0, cz: 0, half })), ground: { rings: bareRings(), cliffs: stoneOf(k.kit, {}), floor: floorOf(k.kit, k.how), plants: k.kit.doc.plants as WorldDoc['plants'] }, ...afternoon(k.row, k.kit.month, lat, lon) }, lib, whole: halves ? whole : null });
      mark('kit'); return k;
    }),
    surveyed.then((h) => { mark('heights'); step({ part: 'heights', done: 1, say: h.native < 3.4 ? `Measured by laser, a point every ${h.native < 1.6 ? 'meter' : `${Math.round(h.native)} meters`}` : h.native < 15 ? `Surveyed every ${Math.round(h.native)} meters` : 'Seen from space, a point every 30 meters' }); return h; }),
    surveys.then((all) => { const s = all.map((l, i) => (i < 3 ? l.filter((q) => meets(q, REACH)) : l)); mark('map'); step({ part: 'map', done: 1, say: s[0].length + s[1].length ? `${count(s[0].filter((b) => b.layer === 'building').length, 'house')}, ${count(s[1].length, 'street')}` : 'No houses or streets on the map' }); return s; }),
  ]);
  const soil = H.lands[0], needles = spiky(soil.h, soil.n, soil.cell);
  join(H.lands);
  // (a small country may have its houses from the one beside it; what is written there is in its own tongue)
  const { cc: within, rc: state } = await Promise.race([called, new Promise<Awaited<typeof called>>((f) => setTimeout(f, 1500, {}))]);
  if (within && within !== kit.cc && kit.doc.traffic) kit.doc.traffic = { ...kit.doc.traffic, left: drivesLeft(within) }; // (Laos keeps to the right, whatever Thailand across the river does)
  if (within && within !== kit.cc && tongued(within)) { kit.cc = within; kit.rc = ''; }
  const known_kits = await index!, round = oldTown(known_kits, lat, lon), old = !!round && !round[4], suited = (t: 'city' | 'suburb'): string => find(known_kits, known_kits[t] ?? known_kits.cells, lat, lon, false).id;
  if (!old) kit.hues = seenWalls(known_kits, lat, lon, kit.cc); // (Jaipur is pink, whatever is common in the country round it)
  const map: Plot['map'] = {};
  for (const s of [...buildings, ...segments, ...base]) (map[s.layer] ??= []).push(s);
  const entered = enter(buildings, await byNow<Known>(fetched.entries)), far = trade();
  // (what the map leads one to suppose of its houses is counted before anybody touches them: guess.ts)
  const supposed = old ? null : o.lend('suppose', { lat, lon, thrifty: !!fetched.thrifty, far, town: pack(buildings.filter((s) => s.layer === 'building' && s.kind === 3 && meets(s, far + 420)), ['id', 'height', 'num_floors', 'is_underground']), kits: [suited('city'), suited('suburb')] }).catch((e) => { console.warn('draft: nothing supposed of its houses', e); return null; });
  // (which shop is in which house is half a second's work in the middle of a city, and nobody asks before its yards are laid)
  const housing = o.lend('shops', { lat, lon, thrifty: !!fetched.thrifty, far, cc: kit.cc, streets: segments.filter((s) => s.kind === 2 && (s.props.subtype ?? 'road') === 'road').map(({ layer, kind, id, p, props }) => ({ layer, kind, id, p, props: { '@name': props['@name'] } })),
    buildings: buildings.filter((s) => s.layer === 'building' && s.kind === 3 && s.props.is_underground !== true && meets(s, far)).map(({ layer, kind, id, p }) => ({ layer, kind, id, p, props: {} })) });
  housing.catch(() => null);
  map.place = [];
  mark('places');
  // (what cooks underground gets no roof, and nobody walks on a tunnel)
  map.building = (map.building ?? []).filter((b) => b.props.is_underground !== true);
  map.building = unhoused(map);
  map.bastion = bastions(map, kit.cc, lat);
  map.ruin = doubtful(map, frame);
  // (a line that is slow with it is waited for a little: without it the map's slabs hang where the tower stands)
  const hand = await Promise.race([fetched.handmade, new Promise<Awaited<typeof fetched.handmade>>((f) => setTimeout(f, 4000, []))]);
  map.stood = cleared(hand, map);
  mark('hand');
  if (kit.cc === 'CZ' && how !== 'country') uncounted(map.building);
  // (a tower told in parts has its height in them, and a photo from its window is not to be looked at through them)
  if (o.tops) seenIn(o.tops, [...map.building, ...(map.building_part ?? [])], frame);
  // (once all else is there a slow line is not waited for: the heights are then guessed, as elsewhere)
  const seenHigh = await Promise.race([rising, new Promise<null>((f) => setTimeout(f, 2500, null))]), many = seenHigh ? measured(map.building, seenHigh) : 0, known_told = await fetched.told, attested = known_told ? attest(map.building, known_told) : null;
  mark('rise');
  if (kit.cc !== 'US') for (const land of H.lands.slice(0, 2)) unspanned(land, segments); // (the survey of the United States must take every bridge out: what stands there is a bank with walls)
  if (H.native > 8) summits(H.lands, [...base, ...mid], H.up);
  const roofed = H.native > 12 ? bare(H.lands, map.building, REACH) : 0;
  if (H.native < 3.4 && how !== 'country') doorsteps(H.lands[0], map.building);
  // (somebody typed 120 floors for a house of twelve: a tower that nobody has a name for, thinner than any that stands, is a slip of the hand)
  // (and so is one that stands far over the twenty tallest of its town: 405 m in Nashik)
  const heights = (map.building ?? []).map((b) => Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2).sort((p, q) => q - p), tallest = heights.length > 400 ? 15 + 2.2 * Math.max(20, heights[20]) : 1e9;
  for (const b of map.building ?? []) if (b.kind === 3 && b.p[0]) {
    const h = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2, r = b.p[0];
    if (h < 60 || (b.props['@name'] && h < 2 * tallest)) continue;
    let a = 0;
    for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) a += r[j] * r[k + 1] - r[k] * r[j + 1];
    if (h > tallest || h > 7 * Math.sqrt(Math.abs(a) / 2) + 30) { delete b.props.height; delete b.props.num_floors; }
  }
  if (kit.cc === 'IT') map.building = recall(map.building, frame);
  const plot: Plot = { frame, kit, living: how, old, yards: null, known: false, shore: null, seed: Math.floor(dice(lat.toFixed(4), lon.toFixed(4)) * 1e6), lands: H.lands, sea: -H.up, map, reach: REACH, sun: null, seen: null, ground: overland(H.lands) }, files: Files = {}, air = (kit.doc.folk as { air?: { feels: number; wind: number } } | undefined)?.air;
  plot.roadway = roadway(hand, plot.ground);
  // the coarser maps say the least where the finer ones begin: each ring its own, the near one with the middle's under it
  const layers = [[...mid.filter((s) => s.layer === 'land_cover'), ...base], mid];
  map.water = map.water?.filter((s) => !lidded(plot, s));

  const lining = o.lend('lines', { plot: { lat, lon, kit: { cc: kit.cc, doc: { roads: kit.doc.roads } } as Kit, living: how, old, known: false, seed: plot.seed, lands: [], sea: plot.sea, sun: null, reach: REACH, yards: null, shore: null, map: { segment: pack(map.segment ?? []), building: pack(map.building, ASKED) } } });
  lining.catch(() => null);
  const wet = water(plot, layers.map((l) => l.filter((s) => s.layer === 'water' && !lidded(plot, s))), air?.wind ?? 3);
  Object.assign(files, wet.files); mark('water');
  step({ part: 'water', done: 1, say: wet.line });
  step({ part: 'roads', done: 0.1 });
  const lines = await lining;
  lined(map, lines); // (before anything is laid beside a street)
  const housedBy = await housing;
  map.place = housedBy.places; map.light = housedBy.lights; plot.known = housedBy.known;
  // (what the photos show, or the map leads one to suppose, may be built of something that this kit has none of: clad() then gives it some. An old town's own kit knows better)
  const odds = new Map(await supposed), seenLooks = Object.values(known_told?.looks ?? {}), abroad = (k: KitRow): number => away(k, lat, lon) + (k.cc === row.cc ? 0 : 4);
  for (const b of map.building) { const o_ = odds.get(String(b.props.id ?? '')); if (o_) b.props['@odds'] = o_.join(' '); }
  const lodged = old || !(odds.size || seenLooks.length) ? { kit, from: [] } : await clad(kit, [...seenLooks, ...unpictured(map.building, seenLooks.length)], known_kits.kits.filter((k) => k.id !== kit.id).sort((a, b) => abroad(a) - abroad(b)).slice(0, 16), (r) => open(o.data, r as KitRow));
  plot.kit = lodged.kit;
  // ---- its great buildings, by rule, beside the rest
  const list = await byNow(fetched.great), free_ = (s: Shape): boolean => !instead(hand, s.p[0]), grand = greats(map, list, frame, kit.cc, REACH, free_), learned = learn(grand, list, o.data), masons = [grand.slice(0, FIRST), grand.slice(FIRST)].map((l, i) => (l.length ? (i ? Promise.resolve() : learned).then(() => o.lend('great', l.map(({ site, fine }) => ({ site, fine })))) : Promise.resolve([])).catch((e) => { console.warn('draft: no great buildings', e); return []; }));
  const unseen = infill(plot);
  plot.yards = yards(plot);
  plot.shore = wet.shore;
  beaches(plot);
  arks(plot);
  embank(plot);
  // ---- the hour: an afternoon of the kit's own month, the sun some way down
  const noon = noonOf(kit.month, lon);
  const top = sun(lat, lon, noon).alt, aim = Math.min(38, top * 0.72);
  let ms = sinking(lat, lon, noon);
  // (deep in a valley that is long after the sun has gone behind the mountain: then as late as it still shines on the spot)
  const dark = (t: number): boolean => {
    const { alt, az } = sun(lat, lon, t), D = Math.PI / 180, u = Math.sin(az * D), v = -Math.cos(az * D), rise = Math.tan((alt - 1.5) * D);
    let out = 0;
    for (const [x, z] of [[0, 0], [90, 0], [-90, 0], [0, 90], [0, -90]]) { const y = plot.ground(x, z); for (let d = 60; d < 14000; d *= 1.07) if (plot.ground(x + u * d, z + v * d) - y > rise * d) { out++; break; } }
    return out > 1;
  };
  for (let t = ms; t >= noon; t -= 6e5) if (!dark(t)) { ms = t; break; }
  // (and one goes to a waterfall when the sun is on it: one that looks east is a dark wall with the sun over it all afternoon)
  const main = wet.falls?.each.filter((f) => Math.hypot(f.foot[0], f.foot[2]) < 480 && (f.name || f.high > 25)).sort((a, b) => b.high - a.high)[0], lit = (t: number): number => { const { alt, az } = sun(lat, lon, t), D = Math.PI / 180; return Math.cos(alt * D) * (Math.sin(az * D) * main!.way[0] - Math.cos(az * D) * main!.way[1]) - Math.abs(alt - aim) / 120; };
  if (main && lit(ms) < 0.2) for (let t = noon - 6 * 3.6e6, most = lit(ms) + 0.2; t < noon + 6 * 3.6e6; t += 6e5) if (sun(lat, lon, t).alt > 14 && lit(t) > most && !dark(t)) { most = lit(t); ms = t; }
  plot.sun = sun(lat, lon, ms);
  const walls = embankAfield(plot, wet.far, REACH - 40);
  // (None of that asked for a color, and hardly anything in the streets does: on a first visit to London they lay waiting for the satellite for 1.8 s. So they are begun without it, and
  // what does need it goes to others the moment it is here: the near square's ground as far as it goes without streets, and that past it, which needs none. Both as it lies now, before the streets change it)
  const known_ = await Promise.race([looking.then(() => true), new Promise<false>((f) => setTimeout(f, 0, false))]), was = known_ ? H.lands : [{ ...H.lands[0], h: H.lands[0].h.slice() }, ...H.lands.slice(1)];
  plot.wine = vinous(plot, RINGS[0].half);
  const sent = { lat, lon, wine: plot.wine, kit: plot.kit, living: how, old, known: plot.known, seed: plot.seed, lands: H.lands, sea: plot.sea, sun: plot.sun, reach: REACH }, houses = housed(plot);
  const farther = { plot: { ...sent, lands: was, yards: null, shore: null, quayed: plot.quayed, map: packed(outside(plot)) }, month: row.month, mid: pack(mid), held: wet.held, houses };
  const nearer = { plot: { ...sent, lands: was.slice(0, 1), yards: null, shore: null, map: {} }, layer: bared(layers[0]), houses };
  const skied = looking.then((sat) => {
    plot.seen = sat;
    const around = o.lend('afar', { ...farther, sat }), begun = o.lend('early', { ...nearer, sat });
    for (const p of [around, begun]) p.catch(() => null); // (whoever waits for them below hears of it)
    return { sat, around, begun };
  });
  skied.catch(() => null);
  if (known_) await skied;
  const places_ = seated(grand, plot);
  (hand as Standing[]).push(...places_);
  if (grand.length) { const lit = grand.filter((g) => /lighthouse/.test(`${g.site.kind} ${g.site.known?.kind ?? ''}`)); map.light = map.light?.filter((q) => !lit.some((g) => Math.hypot(g.x - q.p[0][0], g.z - q.p[0][1]) < 100)); map.infrastructure = map.infrastructure?.filter((q) => q.props.class !== 'lighthouse' || !q.p[0] || !lit.some((g) => Math.hypot(g.x - q.p[0][0], g.z - q.p[0][1]) < 100)); }
  mark('great');
  // (nor does which house stands where: who puts them up begins now, and is told how the ground lies when the streets are laid. The towers miles off come with them, where those are known by now)
  const lots = (skies: Shape[]) => ({ ...sent, yards: plot.yards, shore: wet.shore && { ...wet.shore, banks: [], firm: null, walls: [] }, map: { ...packed({ building: [...map.building, ...skies], building_part: map.building_part, place: map.place, light: [...(map.light ?? []), ...(map.infrastructure ?? []).filter((q) => q.props.class === 'lighthouse')], land_use: map.land_use }), segment: pack(map.segment ?? [], ['class', 'subtype', 'subclass']) } });
  const free = (s: Shape): boolean => !instead(hand, s.p[0]);
  const tall = await Promise.race([beyond.then((t) => skyline(t, map.building).filter(free)), new Promise<null>((f) => setTimeout(f, 0, null))]);
  if (tall) void o.lend('stand', lots(tall)).catch(() => null);
  // (what a street took away beside a pool or a brook, the water in it follows: sink.ts)
  let sunk: Sunk | null = null;
  const dug = (H.lands[0].h as Float32Array).slice(), lying = (trod: () => Uint8Array): void => {
    const { bodies, stillLevel, wet: [on] } = wet.held;
    if (!on || !stillLevel[0]) return;
    sunk = sink(bodies.filter((b) => !b.sea && !b.twice).flatMap((b) => b.parts.filter((q) => q.ring === 0).map(({ p }) => ({ p, runs: b.runs, pool: b.kind === 'pool', area: b.area, level: b.level, thin: b.thin ?? 99 }))), H.lands[0], dug, on, stillLevel[0], trod());
    if (sunk && plot.shore) { const { down } = sunk; plot.shore.level = plot.shore.level.map((y, o) => y - down[o]); }
  };
  const way = await roads(plot, { lying, level: (ask) => o.lend('level', ask), tar: (ask) => o.lend('tar', ask), edges: (ask) => o.lend('edges', ask), free: o.free ?? (() => 0), leveled: () => { void o.lend('leveled', { h: H.lands[0].h as Float32Array }).catch(() => null); }, seen: skied, mapped: unseen ? null : lines.roads });
  const { sat, around, begun } = await skied, sats = [sat, sat];
  // (between two ways laid into one bank a spike of it was left standing, up to four metres high: by Cologne's bridge. A brook's bed is no pit)
  whole(soil.h, soil.n, soil.cell, needles, wet.wet[0]);
  join(H.lands, 0, 1.5); // (banks, quays and streets have changed the near square alone: at its edge it meets the next once more)
  // (the masons have worked beside all this)
  const [close_, yon_] = await Promise.all(masons), stands_ = [...close_, ...yon_.map((q) => ({ ...q, at: q.at + FIRST }))];
  filled(places_, grand, stands_);
  stood(hand, way.files, way.doc, plot.ground);
  Object.assign(files, way.files); mark('roads');
  step({ part: 'roads', done: 1, say: laidWith(kit) });
  step({ part: 'houses', done: 0.1 });
  const skies = tall ?? skyline(await beyond, map.building).filter(free), feet = { h: H.lands[0].h as Float32Array, yards: plot.yards };
  if (!tall) void o.lend('stand', lots(skies)).catch(() => null);
  const stands = async (): ReturnType<typeof raise_> => { await o.lend('stand', lots(skies)); return raise_(); }, raise_ = () => o.lend('raise', feet);
  // (what a photo shows of them may come only now: then they are begun with once more)
  const raising = (o.later ?? Promise.resolve([])).then((seen) => { if (!seen.length) return raise_().catch(stands); seenIn(seen, [...map.building, ...(map.building_part ?? [])], frame); return stands(); }); // (once more, too, if whoever had begun with them has let go)
  raising.catch(() => null);
  step({ part: 'ground', done: 0.1 });
  const near = ground(plot, layers, sats, wet.wet, way.surface, houses, 0, 1, await begun);
  const { kerbs, yards: laying } = way.rest(near.classes[0], (ask, told) => o.lend('yards', { ...ask, plot: { ...sent, lands: H.lands.slice(0, 1), yards: null, shore: null, map: {} } }, (_, t) => { if (t) told(t); }));
  kerbs.catch(() => null); laying.catch(() => null);
  const strewn = near.classes[0].slice(); // (the trees need not wait to hear of the yards)
  Object.assign(files, near.files); mark('near');
  const rest = await around, land = { ...near, rings: [near.rings[0], ...rest.rings.slice(1)], classes: [near.classes[0], ...rest.classes.slice(1)], column: rest.column };
  if (sunk && rest.water.files['w_pos.gzb']) follow(rest.water.files['w_pos.gzb'] as Float32Array, rest.water.files['w_body.gzb'] as Uint8Array, rest.water.doc.water!.bodies, sunk, H.lands[0].n, H.lands[0].half);
  Object.assign(files, rest.files, rest.water.files); mark('ground');
  for (const [k, h] of rest.heights.entries()) H.lands[k + 2].h = h; // (with its lakes' beds)
  // (the blocks past the near mile look like the houses in it, and stand on ground that is as it will be)
  const yonder = raising.then(async ({ files: f, doc: { buildings: B } }) => {
    const facts = f['b_facts.gzb'] as Float32Array | undefined;
    if (!facts || !B || !outer) return null;
    const tall = [...skies.map((t) => ({ x: (t.p[0][0] + t.p[0][4]) / 2, z: (t.p[0][1] + t.p[0][5]) / 2, r: Math.hypot(t.p[0][0] - t.p[0][4], t.p[0][1] - t.p[0][5]) / 2 + 4 })), ...hand.flatMap((t) => (t.takes && Math.max(Math.abs(t.x), Math.abs(t.z)) > REACH - 200 ? [{ x: t.x, z: t.z, r: Math.min(t.reach, 90) }] : []))];
    return o.lend('afield', { lat, lon, lands: H.lands.slice(1, 3), had: (map.building ?? []).map((b) => b.id), facts, stride: B.stride, spans: f['b_spans.gzb'] as Float32Array, tall, from: REACH, to: AFIELD });
  });
  yonder.catch(() => null);
  const drawing = [...near.asides, ...rest.asides].map(({ name, ask }) => ({ name, got: ask.sum === 'colour' && ask.ring === 0 ? kerbs.then(() => o.lend('picture', { ...ask, beds: rest.beds })) : o.lend('picture', ask) }));
  for (const { got } of drawing) got.catch(() => null);
  // ---- its papers, as far as they hang on the ground alone
  const hour = (): Hour => hourOf(row, ms, lat, lon);
  if (kit.doc.plants) files['low.gzb'] = land.low;
  if (land.column) files['column.gzb'] = land.column.file;
  const cliffs = stoneOf(kit, files);
  const grapes = kit.doc.plants ? vines(plot, RINGS[0].half, way.hedges?.kinds.length ?? 0, mid) : null;
  if (grapes) { // (they stand in the garden's list of kinds, whether anybody there has a hedge or not)
    way.hedges ??= { kinds: [], file: 'garden.gzb' };
    way.hedges = { ...way.hedges, kinds: [...way.hedges.kinds, ...grapes.kinds] };
    files[way.hedges.file] ??= new Float32Array(0);
  }
  const { flora: _, ...own } = { ...kit.doc, facing: plot.kit.doc.facing }; // (houses lent by another kit bring what they are laid in)
  if (own.floor) own.floor = floorOf(kit, how) as unknown as typeof own.floor;
  // among shops and where nobody keeps to a lane traffic crawls, and a street holds more of it (traffic_tables.py tells this only of the largest cities)
  const drive = own.traffic;
  if (how === 'city' && drive?.busy === 1 && (drive.lane_discipline ?? 1) < 0.45) own.traffic = { ...drive, busy: +((BUSTLE.test(kit.cc) ? 2 : 1) * (1.25 + Math.min(0.55, (map.place ?? []).filter((q) => Math.max(Math.abs(q.p[0][0]), Math.abs(q.p[0][1])) < 300).length / 300))).toFixed(2) };
  if (own.roads) own.roads = { ...own.roads, wires: wiresOf(plot) } as typeof own.roads;
  const papers = ({ part, town }: Partial<Awaited<typeof called>>) => ({
    photocopy: 1, builder: 'draft', id: 'draft', ...(plot.old ? { old: true } : {}), ...(kit.houses.some((k) => (kit.cc === 'DE' ? /^(alpine|half timbered)/ : /^(alsatian|alpine)|chalet/).test(k.family)) && /^(FR|CH|AT|DE|LI|IT)$/.test(kit.cc) ? { flowers: true } : {}), title: o.name ?? null, place: { ...(town || o.name ? { locality: town ?? o.name } : {}), ...(part ? { neighborhood: part } : {}), country: kit.place.country ?? '', cc: kit.cc, ...(state?.startsWith(`${kit.cc}-`) ? { rc: state } : {}) },
    anchor: { lat, lon, elevation: +H.up.toFixed(1), precise: true }, ...hour(), look: null,
    // (a fair day of that month, as it usually looks there)
    weather: fairDay(kit),
    air: null, toward_sun: null, kp: null, rings: land.rings, reliefs: [], ...own, cliffs, column: land.column ? { beds: 'column.gzb', ...land.column.doc } : null, snow: null, close: null,
    ...(kit.doc.plants ? { plants: { ...trodden(kit, how, land.built), low: { file: 'low.gzb', n: 1024 }, ...(way.hedges ? { garden: way.hedges } : {}), ...(grapes ? { vines: grapes.vines } : {}), feed: undefined, shown: undefined } } : {}),
    ...(kit.doc.life ? { life: tamed(kit, how, land.built) } : {}),
    streets: [], called: housedBy.names, things: [], labels: [], photos: [], ocean: null, ...rest.water.doc, ...way.doc,
  }), got = { lib: (await index!).lib ?? '', whole: halves ? (await index!).whole ?? null : null };
  const piece = (some: Files, doc: Partial<WorldDoc> = {}): void => o.piece?.({ files: some, doc: doc as WorldDoc, ...got });
  // (the near ground's classes, as the yards left them at their edges)
  const trod = Promise.all([kerbs, laying]).then(() => { const k = floored(near.classes[0], houses.on); piece({ 'class0.gzb': k }); return k; });
  trod.catch(() => null);
  // (whoever puts it up may begin with that, while the trees and the houses are still being made: what is missing yet is told by name)
  if (o.lies) {
    const late = ['class0.gzb', ...drawing.map((q) => `${q.name}.webp`)], here = { ...files };
    for (const n of late) delete here[n];
    here[SOON] = files['class0.gzb'];
    o.lies({ files: here, doc: { ...papers(await Promise.race([called, new Promise<Awaited<typeof called>>((f) => setTimeout(f, 0, {}))])), lies: { late, houses: map.building.length > 0 } } as unknown as WorldDoc, ...got });
    for (const { name, got: p } of drawing) void p.then((b) => piece({ [`${name}.webp`]: b }), () => undefined);
  }
  step({ part: 'ground', done: 1, say: groundOf(kit) });
  // (somebody else sees to the trees, while it is thought over here where one stands first)
  const growing = o.lend('trees', { plot: { ...sent, lands: H.lands.slice(0, 2), yards: null, shore: null, map: { land: pack((map.land ?? []).filter((q) => /^tree/.test(String(q.props.class)))), land_use: pack([...(map.land_use ?? []), ...mid].filter((q) => q.kind === 3 && q.props.class === 'vineyard'), ['class']), segment: pack(map.segment ?? [], ['class']), building: pack((map.building ?? []).filter((b, i) => !i || /^(cathedral|basilica|church|abbey|monastery|minster)$/.test(String(b.props.class ?? ''))), ['class']) } }, on: { classes: [strewn, land.classes[1]], low: land.low, built: land.built }, sat, barred: way.barred, stood: known_told?.trees ? { trees: known_told.trees, covers: known_told.covers ?? 512, laser: known_told.sources.laser ? 512 : 0 } : null }).then((green) => {
    Object.assign(files, green.files); mark('trees');
    piece(green.files, { trees: green.doc.trees && { ...green.doc.trees, on: SOON } });
    step({ part: 'trees', done: 1, say: greenOf(kit, green.count) });
    return green;
  });
  growing.catch(() => null);
  const raised = raising.then((built) => {
    Object.assign(files, built.files); mark('houses');
    piece(built.files, { buildings: built.doc.buildings });
    step({ part: 'houses', done: 1, say: wallsOf(kit, map.building.length) });
    return built;
  });
  raised.catch(() => null);
  // ---- where one stands first, and at what hour. (Whoever puts the place up waits for that before all that comes after it here, and most of it is thought over while the houses are still being put up)
  let s = sun(lat, lon, ms);
  // a canyon or a coast is first seen from where its view is, a town from its street
  const busy = crowds(plot, (await index!).crowds);
  const across = Math.round(Math.sqrt(land.classes[0].length)), cell = (q: number): number => Math.max(0, Math.min(across - 1, Math.floor(((q + 512) / 1024) * across))), stones = (x: number, z: number): boolean => { const c = land.classes[0][cell(z) * across + cell(x)]; return c === PAVING || c === COBBLE || (c === SOIL && plot.living === 'city'); /* (trodden earth before one's feet is as empty as slabs) */ };
  const frame_ = framing(plot, way.screens, s, stones), lookouts = way.views(), green = await growing, rocks = mountains(plot, land, green.trunks, H.up), choice = chosen(lookouts, green.trunks, plot, frame_, busy, rocks);
  await trod;
  const up = new Decks(way.doc), outlook = vista(plot, land, rest.wet, s.az, green.trunks, frame_.walls, rocks, (x, z) => up.height(x, z)), falling = below(plot, land, wet.wet[0], wet.falls ?? undefined, frame_.walls);
  const built = await raised, B = built.doc.buildings, beds = way.hedges ? (files[way.hedges.file] as Float32Array).slice() : null; // (the page has them as they were)
  const { views: streets, lively } = choice([...(built.signs ?? []), ...way.signs]);
  // (a pretty lawn above the roofs comes after the town's main street; a bay, a gorge or a viewpoint on the map before it)
  // (and the water a town lies on, seen over its roofs, before them all)
  const over = pinned(plot.frame).length || outlook?.view.score === 30 ? null : famous(plot, green.trunks, frame_.walls, frame_.flank, (map.place ?? []).flatMap((q) => (q.p[0] && windowed(q) ? [[q.p[0][0], q.p[0][1]] as const] : [])), (x, z) => { const c = land.classes[0][cell(z) * across + cell(x)]; return c === BED ? 0 : c === ASPHALT ? 0.6 : c === FOREST ? 0.4 : c === PAVING || c === COBBLE ? 1 : 0.85; });
  const best = outlook?.view, won = !!best && best.score !== 30 && pinned(plot.frame).length > 0 /* (a street has won there before a judge: no lookout by rule goes before it) */, first = !!best && (best.name.startsWith('From ') || best.score! >= (outlook!.sea > 0.35 ? 21 : 26)) && !won, open_ = best ? [best] : [], others = best && (lively || won) && !first ? [streets[0], ...open_, ...streets.slice(1)] : [...open_, ...streets];
  // (a great fall is what one came for; a thread of water behind the houses is one more thing to see)
  if (over && over.score! > 1.6) others.splice(over.score! > (/^(Along|Before) /.test(over.name) ? 2 : 4) ? 0 : 1, 0, over); // (what the town is known by, at the end of a street or over its square)
  const great = !!falling && falling.score! > 9 && best?.score !== 30 /* (whoever asked for Neuschwanstein is not set down under the fall behind it) */, views = (falling ? (great ? [falling, ...others] : falling.score! > 4.5 ? [...others.slice(0, 2), falling, ...others.slice(2)] : others) : others).slice(0, 5);
  if (views[0] && !views[0].great && !great) Object.assign(views[0], lookedAt(plot, views[0]));
  // (and one comes at the hour that lights it: not before its shops are open, nor when the sun stands overhead)
  if (views[0] && !(main && great)) {
    const worth = (t: number): number => { const q = sun(lat, lon, t); return frame_.light(views[0], q) - 0.012 * Math.max(0, q.alt - 45) - 0.02 * Math.max(0, 24 - q.alt) - 0.12 * Math.max(0, (noon - 1.5 * 3.6e6 - t) / 3.6e6); }, was = ms; // (nor before people are about)
    let most = worth(was) + 0.12;
    for (let t = noon - 3.5 * 3.6e6; t <= noon + 5.5 * 3.6e6; t += 1.2e6) if (sun(lat, lon, t).alt > Math.min(16, aim * 0.8) && worth(t) > most && !dark(t)) { most = worth(t); ms = t; }
    s = sun(lat, lon, ms);
  }
  mark('views');
  if (views[0] && BUSTLE.test(kit.cc)) views[0].clear = 12; // (a street that lives on its stalls and sellers has them nearer by)
  if (beds) low(beds, way.hedges!.kinds, views);
  way.greet(views);
  // (nobody meets a famous square past a waste bin, nor may anybody leave a scooter on it)
  const halls = known(frame).flatMap((k) => k.spots.map(([x, z]) => [Math.round(x), Math.round(z), 75] as [number, number, number]));
  if (halls.length && way.doc.things) way.doc.things = way.doc.things.filter((t) => t[0] !== 'bin' || !views.some((v) => Math.hypot(t[1] - v.x, t[3] - v.z) < 16));
  if (halls.length && views[0]) views[0].shows = SHOWN.map(([la, lo, w]): [number, number, number] => [...frame.plan(la, lo).map((v) => +v.toFixed(1)) as [number, number], w]).filter(([x, z]) => Math.hypot(x - views[0].x, z - views[0].z) < 110);
  greeting(views, way.doc.streets ?? [], busy, plot, (await index!).crowds);
  const life = kit.doc.folk && B?.rows ? outdoors(plot, kit.doc.folk as object, built.files['b_rows.gzb'] as Float32Array, B.shop_row, B.shops, land.classes[0], land.low, views, way.doc.bays) : [];
  // (a kit's own crowds are its town's: where the draft lies, others are)
  const first_ = { ...hour(), views, stands: views.map((v) => [v.x, v.z, v.y, v.yaw]), folk: kit.doc.folk ? { ...(kit.doc.folk as object), spots: [...spots(plot), ...life], throngs: undefined, crush: busy, ...(halls.length ? { clear: halls } : {}) } : undefined } as Partial<WorldDoc>;
  piece({}, first_);
  if (beds) files[way.hedges!.file] = beds;

  // ---- and what is seen later
  const blocks = await yonder;
  const spans = crossings(plot, 512, REACH), yon = blocks || spans.length || walls.length ? Float32Array.from([...(blocks ?? []), ...spans, ...walls]) : null;
  if (yon) files['afield.gzb'] = yon;
  mark('afield');
  for (const { name, got } of drawing) files[`${name}.webp`] = await got;
  mark('pictures');
  Object.assign(files, await kerbs, await laying, await way.tar);
  files['class0.gzb'] = await trod; mark('yards');

  // ---- its papers, but for what hangs on where one stands
  const named = await called, rail = trams(way.rails, map.infrastructure ?? [], way.named, kit.cc ?? '', named.town ?? '', !!(kit.doc.traffic as { left?: boolean } | undefined)?.left);
  const doc = {
    ...papers(named), ...built.doc, ...green.doc, ...(yon ? { afield: 'afield.gzb' } : {}), ...first_, ...(rail ? { trams: rail.doc } : {}),
    ...(stands_.length ? { greats: stands_.map(({ at, it, top }) => { const g = grand[at], x = g.x + it.door[0], z = g.z + it.door[1]; return { name: g.site.name, kind: g.site.known?.kind ?? g.site.kind, x: +x.toFixed(1), y: +plot.ground(x, z).toFixed(1), z: +z.toFixed(1), front: Math.round(it.front), top: +top.toFixed(1), reach: Math.round(g.reach) }; }) } : {}),
    stories: (o.stories ?? []).flatMap(({ title, text, lat: a, lon: b }) => { const [x, z] = frame.plan(a, b); return Math.max(Math.abs(x), Math.abs(z)) < 520 ? [{ title, text, x: +x.toFixed(1), y: +plot.ground(x, z).toFixed(1), z: +z.toFixed(1) }] : []; }),
    peaks: peaks(plot, [...base, ...mid, ...rest.points]), overlooked: [],
    receipt: [
      { part: 'terrain', how: 'surveyed', source: 'Mapterhorn terrain tiles, from open national elevation surveys', detail: `a point every ${H.native < 2 ? H.native.toFixed(1) : Math.round(H.native)} m here` },
      ...(roofed > 1 ? [{ part: 'ground under the town', how: 'inferred', source: 'Mapterhorn terrain tiles, Overture Maps', detail: `the survey was made from orbit and saw roofs: up to ${Math.round(roofed)} m of them are taken off, down to the lowest ground round about` }] : []),
      ...(sat ? [{ part: 'ground colour', how: 'surveyed', source: 'Contains modified Copernicus Sentinel-2 data', detail: sat.from.join(', ') }] : []),
      ...(land.column ? [{ part: 'layers of the rock', how: 'surveyed', source: 'Mapterhorn terrain tiles and Copernicus Sentinel-2', detail: `${Math.round(land.column.tall)} m of beds laid back to where they formed; height alone tells ${Math.round(land.column.told * 100)}% of where cliffs stand` }] : []),
      { part: 'the draft', how: 'invented', source: 'Photocopy', detail: `made in this browser from the map; walls, windows, trees and people follow what is usual round ${kit.place.locality || kit.id}, and not what really stands here` },
      ...(stands_.length ? [{ part: 'great buildings', how: 'invented', source: 'Photocopy, Overture Maps, Wikidata', detail: `${count(stands_.length, 'church, castle or the like', 'churches, castles and the like')} raised by rule on their mapped outlines${list.length ? ', in the manner and of the age the open catalogue gives' : ''}: heights are the map\'s where it has them; what is carved on them is what is usual for their kind, not what really is there` }] : []),
      ...(unseen ? [{ part: 'houses nobody has mapped', how: 'invented', source: 'Photocopy', detail: `${unseen} of them, along lanes where the map has only some of the houses` }] : []),
      ...(skies.length ? [{ part: 'skyline', how: 'inferred', source: 'Overture Maps', detail: `${count(skies.length, 'tall building')} beyond the draft's edge, up to eleven kilometers off, as plain blocks of their mapped height` }] : []),
      ...(blocks ? [{ part: 'houses past the near mile', how: 'inferred', source: 'Overture Maps', detail: `${count(blocks.length / EACH, 'block')} out to ${(AFIELD / 1000).toFixed(0)} km: their outlines are the map's, their heights and colors those of houses near by that are as large` }] : []),
      ...(rail ? [{ part: 'tram tracks', how: 'mapped', source: 'Overture Maps, OpenStreetMap', detail: `${rail.km.toFixed(1)} km of rail in the streets, with ${rail.doc.tracks.reduce((n, t) => n + t.stops.length, 0)} stops${rail.doc.tracks.some((t) => t.make === 'cable') ? ", among them San Francisco's cable cars" : ''}` }] : []),
      ...(housedBy.count.kept ? [{ part: 'shops and their names', how: 'mapped', source: 'Overture Maps places, OpenStreetMap', detail: `${count(housedBy.count.kept, 'shop')} of ${count(housedBy.count.given, 'entry', 'entries')} for this town: each in the house of its address or of its own dot, those marked closed left out, nobody's whole name shown${housedBy.known ? '' : '; shops the map has not heard of have their trade over the door'}` }] : []),
      ...(attested?.measured ? [{ part: 'heights and roofs of houses', how: 'surveyed', source: known_told!.sources.laser ?? '', detail: `${count(attested.measured, 'house')} as high as a laser met them, with the kind of roof it saw` }] : []),
      ...(odds.size ? [{ part: 'looks of houses nobody photographed', how: 'inferred', source: 'Overture Maps', detail: `${count(odds.size, 'house')} drawn by lot as old, a block or of our time, with walls and a roof to suit, by the odds that the map gives it: how large and close they stand and how many shops are near. In towns it had never seen that was right for the kind of house in two cases of three. One whose height nobody tells stands as high as such houses do elsewhere, or as those beside it${lodged.from.length ? `. Some are of a sort or a material that this region's kit has none of, taken from ${lodged.from.join(' and ')}` : ''}` }] : []),
      ...(attested?.looked ? [{ part: 'looks of houses', how: 'inferred', source: known_told!.sources.looks ?? '', detail: `${count(attested.looked, 'house')} chosen to suit photos of them: whether they are old or of our time, what the walls are made of and whether the roof is flat, as a network reads it. The others lean to what those have in common${lodged.from.length && !odds.size ? `, some of them of a sort or a material that this region's kit has none of, taken from ${lodged.from.join(' and ')}` : ''}` }] : []),
      ...(attested?.seen ? [{ part: 'colors of houses', how: 'surveyed', source: [known_told!.sources.air, known_told!.sources.photos].filter(Boolean).join('; '), detail: `${count(attested.seen, 'house')} with a roof or a wall somebody photographed` }] : []),
      ...(known_told?.trees ? [{ part: 'where trees stand', how: 'surveyed', source: [known_told.sources.laser, known_told.sources.canopy].filter(Boolean).join('; '), detail: `${count(known_told.trees.length, 'tree')}, each where it was measured and as tall; which kind it is, is inferred` }] : []),
      ...(entered ? [{ part: 'ages and walls of houses', how: 'surveyed', source: REGISTERS[row.cc], detail: `${count(entered, 'house')} with the year, floors or wall the register gives; no names, prices or uses are asked for` }] : []),
      ...(way.doc.receipt ?? []), ...(built.doc.receipt ?? []), ...kit.receipt.filter((r) => r.part !== 'kit'),
    ],
    credits: [{ name: 'Overture Maps Foundation, © OpenStreetMap contributors (ODbL)', url: 'https://docs.overturemaps.org/attribution/' }, { name: 'Mapterhorn terrain tiles, from open national elevation surveys', url: 'https://mapterhorn.com/attribution' }, { name: 'Contains modified Copernicus Sentinel-2 data', url: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/' }, ...(housedBy.count.kept ? [{ name: 'Names of places: Overture Maps Foundation, with data of Meta, Microsoft and BrightQuery (CDLA Permissive 2.0), Foursquare OS Places (Apache 2.0) and All the Places (CC0)', url: 'https://docs.overturemaps.org/attribution/' }] : []), ...(housedBy.count.second ? [{ name: 'Shops from OpenStreetMap, © OpenStreetMap contributors (ODbL)', url: 'https://www.openstreetmap.org/copyright' }] : []), ...(entered ? [row.cc === 'FR' ? { name: 'BD TOPO, © IGN (Licence Ouverte 2.0)', url: 'https://geoservices.ign.fr/bdtopo' } : { name: 'Basisregistratie Adressen en Gebouwen, Kadaster (public domain)', url: 'https://www.pdok.nl/introductie/-/article/basisregistratie-adressen-en-gebouwen-ba-1' }] : []), ...(many ? [{ name: 'Building heights: Google Open Buildings 2.5D Temporal Dataset (CC BY 4.0)', url: 'https://sites.research.google/gr/open-buildings/temporal/' }] : []), ...kit.credits.filter((c) => !/Overture|Mapterhorn|Copernicus Sentinel-2 data$/.test(c.name))],
  } as unknown as WorldDoc;

  mark('all');
  return { files, doc, ...got, took };
}

/** what lies on the near ground, before the yards have been laid to their edges: enough to keep trees out of houses and roads, which are drawn long before that is settled */
const SOON = 'soon0.gzb';

/** Beds of shrubs right at the feet of somebody who looks past them are low ones: at three metres a knee-high bush is a third of the picture. */
function low(rows: Float32Array, kinds: { form?: string }[], views: { x: number; z: number; yaw: number }[]): void {
  for (const v of views) {
    const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
    for (let i = 0; i < rows.length; i += 7) {
      const x = rows[i + 1] - v.x, z = rows[i + 2] - v.z, d = Math.hypot(x, z);
      if (d < 11 && x * ux + z * uz > 0.3 * d && kinds[rows[i]]?.form !== 'hedge') rows[i + 3] = Math.min(rows[i + 3], 0.14 + 0.05 * d);
      if (d < 8 && x * ux + z * uz > 0.5 * d && kinds[rows[i]]?.form !== 'hedge') rows[i + 3] = Math.min(rows[i + 3], 0.05);
      if (d < 4.4 && /^(briar|twigs)$/.test(kinds[rows[i]]?.form ?? '')) rows[i + 3] = 0.05; // (of a loose bush one sees a lone shoot reach into the picture)
    }
  }
}

/** What the rock is, for wherever the ground stands bare: a wall has its cracks and its grain, near and miles off. No cliff is built of its own here. */
/** What lies on its ground wherever nobody built. */
function floorOf(kit: Kit, how: Living): WorldDoc['floor'] {
  const { floor, materials } = kit.doc as unknown as WorldDoc, f = floor?.['0'];
  if (how !== 'city' || !EARTHEN.test(kit.cc) || f?.[1] !== 'thin-turf') return floor;
  const has = ['desert-ground', 'dry-earth', 'gravel'].find((q) => q !== f[0] && materials?.list.some((v) => v.id === q));
  return { ...floor, 0: [f[0], has ?? f[0], has ? 0.35 : 0, 0] }; // (nor is there turf in it where a town walks)
}
function stoneOf(kit: Kit, files: Files): WorldDoc['cliffs'] {
  const { kind, bedded, weak } = (kit.rock ?? {}) as { kind?: string; bedded?: number; weak?: number[][] }, stones = kit.doc.materials as { list?: { id: string }[] } | undefined;
  if (!kind || !stones?.list?.some((q) => q.id === kind)) return undefined;
  files['no_cliffs.gzb'] = new Uint8Array(0); files['no_beds.gzb'] = new Uint8Array(64).fill(128);
  return { kind, bedded: bedded ?? 0, ...(weak ? { weak } : {}), beds: 'no_beds.gzb', pile: 120, dip: [0, 0], tiles: [], position: 'no_cliffs.gzb', normal: 'no_cliffs.gzb', colour: 'no_cliffs.gzb', quads: 'no_cliffs.gzb' };
}

/** Hours ahead of Greenwich then and there. */
function offset(tz: string | undefined, ms: number, lon: number): number {
  if (tz) try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(ms).map((q) => [q.type, Number(q.value)]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 6e4) * 6e4) / 9e5) / 4;
  } catch { /* a browser that has never heard of it */ }
  return Math.round(lon / 15);
}

/** Where people gather, from the map: squares and walks, parks, playing fields, benches. */
function spots(plot: Plot): unknown[] {
  const out: unknown[] = [], busy = { city: 1, town: 0.55, country: 0.25, wild: 0.1 }[plot.kit.kind] ?? 0.5, H = 505;
  const shops = (plot.map.place ?? []).map((p) => p.p[0]), near = (x: number, z: number, r: number) => { let n = 0; for (const q of shops) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r) n++; return n; };
  const add = (s: Shape, what: string, per: number, most: number, hours: string) => {
    const p = s.p[0], area = Math.abs(turn(p)) / 2;
    let x = 0, z = 0;
    for (let i = 0; i < p.length; i += 2) { if (Math.max(Math.abs(p[i]), Math.abs(p[i + 1])) > H) return; x += p[i]; z += p[i + 1]; }
    x /= p.length / 2; z /= p.length / 2;
    const n = Math.min(most, area * per * busy * Math.min(1.6, 0.35 + near(x, z, 90) / 40));
    if (n >= 0.6) out.push({ do: what, n: +n.toFixed(1), hours, area: [...p].map((v) => +v.toFixed(1)), ...(s.props['@name'] ? { name: s.props['@name'] } : {}) });
  };
  for (const s of plot.map.land_use ?? []) if (s.kind === 3) {
    const c = String(s.props.class);
    if (c === 'plaza' || c === 'pedestrian' || c === 'marketplace') add(s, 'stroll', 0.018, 180, 'street');
    else if (c === 'park' || c === 'garden') { add(s, 'stroll', 0.0006, 24, 'leisure'); if (Math.abs(turn(s.p[0])) > 5000) add(s, 'picnic', 0.0004, 14, 'leisure'); } else if (c === 'beach') { add(s, 'sunbathe', 0.004, 90, 'beach'); } else if (c === 'pitch') { const g = String(told<Record<string, string>>(s.props, 'source_tags')?.sport ?? ''); if (/soccer|football/.test(g)) add(s, 'football', 0.003, 14, 'sport'); else if (/basketball/.test(g)) add(s, 'basketball', 0.02, 8, 'sport'); else if (/^tennis/.test(g)) { const at = oneCourt(s.p[0], dice(s.id, 'court')); if (at) add({ ...s, p: [Float64Array.from(at)] }, 'tennis', 0.02, 4, 'sport'); } }
  }
  for (const s of plot.map.land ?? []) if (s.kind === 3 && (s.props.class === 'beach')) add(s, 'sunbathe', 0.003, 90, 'beach');
  const seats = (plot.map.infrastructure ?? []).filter((s) => s.kind === 1 && s.props.class === 'bench' && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < H);
  if (seats.length) out.push({ do: 'bench', n: Math.min(40, seats.length * 0.4), hours: 'leisure', at: seats.slice(0, 60).flatMap((s) => [+s.p[0][0].toFixed(2), +s.p[0][1].toFixed(2), +(dice(s.id) * 6.28).toFixed(2)]) });
  return out;
}

function peaks(plot: Plot, from: Shape[]): unknown[] {
  const got = new Map<string, unknown>();
  for (const s of from) if (s.kind === 1 && /^(peak|volcano|hill)$/.test(String(s.props.class)) && s.props['@name'] && !got.has(String(s.props['@name']))) {
    const [x, z] = s.p[0];
    if (Math.max(Math.abs(x), Math.abs(z)) < 32000) got.set(String(s.props['@name']), { name: s.props['@name'], x: +x.toFixed(1), y: +plot.ground(x, z).toFixed(1), z: +z.toFixed(1), elevation: Number(s.props.elevation) || null });
  }
  return [...got.values()].slice(0, 200);
}

// ---------------------------------------------------------------------------------------------- one true line about each part, out of the kit
type Named = { name?: string; id?: string };
const first = (l: unknown, n: number): string[] => (Array.isArray(l) ? (l as Named[]).map((q) => q.name ?? '').filter(Boolean).slice(0, n) : []);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
function laidWith(kit: Kit): string { const l = (kit.paving.skins.list as Named[]), r = kit.paving.runs[0]?.row[0], id = kit.paving.laid[r ?? 0], s = l.find((q) => q.id === id)?.name; return s ? cap(s.replace(/^footway (?=asphalt)/, '')) : 'Kerbs, paint and paving of the country'; }
/** The builder's own words for a kind of house, as one would say them. */
const SAID: Record<string, string> = { 'hanse brick house': 'brick houses of the Hanse', 'brussels house': 'Brussels town houses', 'brussels brick': 'Brussels town houses of brick', 'west storefront': 'painted storefronts', 'river plate house': 'Italianate town houses', 'river plate flats': 'balconied flats', 'arid earth': 'houses of earth', 'andalusian white': 'white Andalusian houses', 'brazilian colonial': 'Brazilian colonial houses', 'cape dutch': 'Cape Dutch houses', 'colonial town': 'colonial town houses', cotswold: 'Cotswold stone', cycladic: 'white Cycladic houses', 'granite village': 'granite houses', 'half timbered': 'half-timbered houses', 'nordic town': 'Nordic town houses', 'old french town': 'old French town houses', 'french town house': 'plain French town houses with shutters', 'portuguese town': 'Portuguese town houses', 'spanish town': 'Spanish town houses', 'curtain wall': 'glass offices', machiya: 'machiya', rorbu: 'rorbuer', 'tokyo pencil': 'narrow Tokyo buildings', 'nordland house': 'Nordland houses', 'falu cottage': 'red Falun cottages', 'southern porch house': 'porch houses of the South', 'iron clad house': 'iron-clad houses', 'iron hill house': 'iron-clad hill houses', 'aegean block': 'Aegean apartment houses', alpine: 'Alpine chalets', 'alpine timber': 'Alpine timber houses', 'apulian white': 'white houses of Apulia', 'block and tin': 'block houses under tin roofs', 'british semi': 'British semis', 'dales stone': 'stone houses of the Dales', 'florida block': 'Florida block houses', gruenderzeit: 'Gründerzeit houses', haussmann: 'Haussmann apartment houses', 'japan house': 'Japanese houses', 'levant stone': 'Levantine stone houses', 'log izba': 'log izbas', 'london stock': 'London stock brick', 'male block': 'narrow painted blocks', 'medina rose': 'rose-red medina houses', 'medina white': 'white medina houses', 'modern infill': 'new apartment houses', 'old tbilisi': 'balconied houses of old Tbilisi', 'panel slab': 'concrete panel blocks', 'postwar brick': 'postwar brick', provence: 'Provençal houses', queenslander: 'Queenslanders', 'ranch stucco': 'stucco ranch houses', 'rowhouse brick': 'brick rowhouses', 'scots tenement': 'Scottish tenements', 'craigleith tenement': 'tenements of gray sandstone', 'new town terrace': 'Georgian terraces', 'glasgow tenement': 'tenements of red and blond sandstone', 'granite terrace': 'houses of granite', 'sf edwardian': 'San Francisco Edwardians', 'sf stucco': 'stucco row houses', 'sf victorian': 'San Francisco Victorians', 'slab edge tower': 'concrete towers', stalinka: 'stalinkas', 'stone village': 'stone houses', 'terrace lace': 'terraces with iron lace', 'tiled front': 'tiled house fronts', 'town of the middle': 'plastered town houses', 'us house': 'clapboard houses', 'village villa': 'village houses', 'yemen tower': 'Yemeni tower houses', 'prewar apartments': 'prewar apartment houses', 'japanese house': 'Japanese houses', 'us ranch': 'ranch houses', 'office grid': 'offices', 'office ribbon': 'offices with bands of windows' };
const NATIONS = /\b(alsatian|andalusian|andean|apulian|australian|brazilian|breton|cape dutch|caribbean|dalmatian|flemish|french|german|huizhou|italian|javanese|khmer|mallorcan|newari|nordic|ottoman|portuguese|spanish|tuscan|tokyo|new england|tbilisi|walser)\b/g;
function family(f: string): string {
  const s = SAID[f] ?? f.replace(NATIONS, (w) => w.replace(/(^| )[a-z]/g, (c) => c.toUpperCase()));
  return SAID[f] || /(s|brick|stucco|stone|adobe|walls?|concrete|granite|plaster|white|glass|timber|frame|infill)$/.test(s) ? s : s.replace(/y$/, 'ie').replace(/(ch|x)$/, '$1e') + 's';
}
function wallsOf(kit: Kit, n: number): string { if (!n) return 'Nobody lives here'; const w = new Map<string, number>(); for (const h of kit.houses) if (!/^(shed|church|civic)$/.test(h.family)) w.set(h.family, (w.get(h.family) ?? 0) + h.share); return cap([...w].sort((a, b) => b[1] - a[1]).slice(0, 2).map((q) => family(q[0])).join(', ')); }
function greenOf(kit: Kit, n: number): string { const t = first((kit.doc.flora as { trees?: unknown } | undefined)?.trees, 3); return t.length ? cap(t.join(', ')) : count(n, 'tree'); }
function groundOf(kit: Kit): string { const t = first((kit.doc.materials as { list?: unknown } | undefined)?.list, 1); return t.length ? cap(t.join(', ')) : 'Earth and grass'; }
