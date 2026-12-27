// What the maker of drafts lets others do beside it (hand.ts, a worker): each needs nothing but what it is given, and is the same to the bit
// wherever it is done. Pictures come back as files. (The page opens a picture of any kind, whatever its name ends in.)
import { afield } from './afield';
import { Frame } from './frame';
import { guesses } from './guess';
import { bared, early, ground, work, type Aside, type Early, type Grounds, type Roofs } from './ground';
import { raised, type Stands } from './great/find';
import type { Site } from './great/site';
import { heights, readyHeights, type Heights } from './heights';
import type { Close } from './heights';
import { houses } from './houses';
import { housed } from './paper';
import { linesOf, type Lines } from './lines';
import { unpack, unpacked, type Parcel } from './parcel';
import { settle, type Told } from './places';
import { byNow, overland, survey, type Part, type Plot, type Shape } from './plot';
import { yardsOf, type YardsAsk } from './roads';
import type { Trim } from './roads-rest';
import { levelOf } from './roads-ground';
import { edgesOf } from './roads-kerbs';
import { tarOf } from './roads-tar';
import { seen, type Seen } from './sat';
import { second } from './second';
import { trees, type Soil } from './trees';
import { lidded, waterAfar, type Held } from './water';

/** A plot without what can't be sent from one worker to another. */
export type Sent = Omit<Plot, 'frame' | 'ground' | 'map'> & { lat: number; lon: number; map: Record<string, Parcel> };
const whole = ({ lat, lon, map, ...p }: Sent): Plot => ({ ...p, map: unpacked(map), frame: new Frame(lat, lon), ground: overland(p.lands) });

export async function picture(a: Aside): Promise<Blob> {
  const px = work(a), w = Math.round(Math.sqrt(px.length / 4)), c = new OffscreenCanvas(w, w);
  c.getContext('2d')!.putImageData(new ImageData(px, w, w), 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}

/** What lies past the middle square, as the map and the satellite have it: a third of all there is to fetch, and nothing near the spot waits for it. Whoever fetches it keeps it for `afar`. */
type Spot = { lat: number; lon: number; month: number };
type Beyond = Promise<[Shape[], Shape[], Seen | null]>;
const kept = new Map<string, { got: Beyond; go: () => void }>();
/** `wait`: only what is small and what the rest is found by, until somebody asks again: the lists of the map's tiles and of the satellite's pictures, one after another, take as long as the tiles themselves. */
function beyond({ lat, lon, month }: Spot, wait = false): Beyond {
  const key = `${lat} ${lon} ${month}`, f = new Frame(lat, lon);
  let k = kept.get(key);
  if (!k) {
    let go!: () => void;
    const gate = new Promise<void>((done) => { go = done; });
    kept.set(key, (k = { go, got: Promise.all([
      survey(f, 'base', ['water', 'land', 'land_use', 'land_cover'], 33000, [9, 8], gate), survey(f, 'base', ['land_cover', 'water'], 131000, [7, 6], gate).catch(() => []), seen(f, 33000, 660, month, 160, 5, gate).catch(() => null),
    ]) }));
    k.got.catch(() => kept.delete(key));
  }
  if (!wait) k.go();
  return k.got;
}

/** The shops of the map, its doors and the shops of a second map: in a big city tens of thousands of entries, which would take longer to hand over than to read. Whoever fetches them keeps them for `shops`. */
type Trade = { lat: number; lon: number; far: number; thrifty: boolean };
interface Traded { places: Promise<Shape[]>; doors: Promise<Shape[]>; twice: Promise<Shape[]> }
const trades = new Map<string, Traded>();
function traded({ lat, lon, far, thrifty }: Trade): Traded {
  const key = `${lat} ${lon} ${far}`, f = new Frame(lat, lon);
  let t = trades.get(key);
  if (!t) trades.set(key, (t = {
    places: survey(f, 'places', ['place'], far, 14, false, far).catch(() => []),
    // (which house a shop is in: by its house number, and by a second map of the same shops)
    doors: survey(f, 'addresses', ['address'], far + 60, 14, false, far + 320).catch(() => []),
    twice: thrifty ? Promise.resolve([]) : second(f, far).catch(() => []),
  }));
  return t;
}

/** The outlines of the town past the near mile: whoever fetches them keeps them for `afield`. */
const outlines = new Map<string, Promise<Shape[]>>();
const outer = (lat: number, lon: number, to: number): Promise<Shape[]> => {
  const key = `${lat} ${lon} ${to}`;
  let p = outlines.get(key);
  if (!p) outlines.set(key, (p = survey(new Frame(lat, lon), 'buildings', ['building'], to, 13, true, to).catch(() => [])));
  return p;
};
/** `had`: the houses put up in full, by their ids; `lands`: the ground past the near square. The rest as `afield` in afield.ts has it. */
export interface AfieldAsk { lat: number; lon: number; lands: Plot['lands']; had: string[]; facts: Float32Array; stride: number; spans: Float32Array; tall: { x: number; z: number; r: number }[]; from: number; to: number }

let standing: { made: ReturnType<typeof houses>; go: () => void; level: () => void; plot: Plot } | null = null;

/** `mid`: the middle square's map and what the satellite saw of it; `held`: its water and the near square's. */
export interface AfarAsk { plot: Sent; month: number; mid: Parcel; sat: Seen | null; held: Held; houses: Roofs }
/** ... with the water of all rings, the ground under the far ones' (heights of the two outer rings) and the points of the map out there. */
export interface Afar extends Grounds { asides: { name: string; ask: Aside }[]; water: Part; wet: (Uint8Array | null)[]; heights: Float32Array[]; points: Shape[] }
export const JOBS = {
  picture,
  /** The houses in two goes: which of them stands where, while the streets are still being laid ... */
  stand: async (p: Sent): Promise<void> => {
    let go!: () => void, level!: () => void;
    const plot = whole(p), made = houses(plot, new Promise<void>((f) => { go = f; }), new Promise<void>((f) => { level = f; }));
    made.catch(() => undefined);
    standing = { made, go, level, plot };
  },
  /** (the ground has been leveled for the streets; what they do to it after that is little) */
  leveled: async ({ h }: { h: Float32Array }): Promise<void> => {
    if (!standing) return;
    if (standing.plot.lands[0].h !== h) standing.plot.lands[0].h.set(h);
    standing.level();
    await new Promise((f) => setTimeout(f, 0));
  },
  /** ... and then the houses themselves, on the near square's ground as those have left it, with the garages that a car can come to: asked of whoever did the first (maker.ts) */
  raise: async ({ h, yards }: { h: Float32Array; yards: Plot['yards'] }): ReturnType<typeof houses> => {
    if (!standing) throw new Error('nobody has begun with the houses');
    const s = standing;
    standing = null;
    s.plot.yards = yards;
    if (s.plot.lands[0].h !== h) s.plot.lands[0].h.set(h);
    s.level(); s.go();
    return s.made;
  },
  heights: ({ lat, lon }: { lat: number; lon: number }, step: (done: number, close?: Close) => void): Promise<Heights> => heights(new Frame(lat, lon), step),
  /** what `heights` asks first; with a spot, for that one */
  ready: (at: { lat: number; lon: number } | null): Promise<void> => readyHeights(at ? new Frame(at.lat, at.lon) : undefined),
  /** the colours of the middle square */
  colours: ({ lat, lon, month }: Spot): Promise<Seen | null> => seen(new Frame(lat, lon), 4300, 860, month, 20, 2),
  /** what that hangs on, long before */
  toward: async (spot: Spot): Promise<void> => { beyond(spot, true).catch(() => null); },
  beyond: (spot: Spot): Promise<void> => beyond(spot).then(() => undefined),
  /** what the maps know of the shops round the spot */
  trade: async (o: Trade): Promise<void> => { traded(o); },
  /** the outlines of the houses past the near mile ... */
  outer: async ({ lat, lon, to }: { lat: number; lon: number; to: number }): Promise<void> => { void outer(lat, lon, to); },
  /** ... and the blocks that stand for them, once it is known what the near ones look like */
  afield: async ({ lat, lon, lands, had, facts, stride, spans, tall, from, to }: AfieldAsk): Promise<Float32Array | null> => {
    const seen = await outer(lat, lon, to);
    outlines.clear();
    return afield({ frame: new Frame(lat, lon), ground: overland(lands) }, new Set(had), seen, facts, stride, spans, tall, from, to);
  },
  /** which shop is in which house (places.ts), `far` metres round the spot, with no more of the houses and streets than that takes */
  shops: async ({ buildings, streets, cc, ...o }: Trade & { buildings: Shape[]; streets: Shape[]; cc: string }): Promise<Told> => {
    const t = traded(o), [places, doors, twice] = await Promise.all([t.places, byNow(t.doors), byNow(t.twice)]);
    trades.clear();
    return settle(places, doors, twice, buildings, streets, o.far, cc);
  },
  /** what the map leads one to suppose of each house within `far`: `town`, all of them that stand near enough to count, `kits` as `guesses` has them. Asked of whoever has the shops, before those are asked for. */
  suppose: async ({ town, kits, ...o }: Trade & { town: Parcel; kits: [string, string] }): Promise<[string, number[]][]> => guesses(unpack(town), (await traded(o).places).filter((q) => q.kind === 1).map((q) => [q.p[0][0], q.p[0][1]]), o.far, o.far, [o.lat, o.lon], kits),
  /** the near square's ground, as far as it goes without its streets; `layer`: what of the map says it (`bared`) */
  early: async ({ plot, layer, sat, houses: roofs }: { plot: Sent; layer: Shape[]; sat: Seen | null; houses: Roofs }): Promise<Early> => early(whole(plot), layer, sat, roofs),
  /** the yards between the pavements and the houses; what the kerbs and the classes learn of them comes long before */
  yards: ({ plot, ...ask }: YardsAsk & { plot: Sent }, step: (done: number, part?: Trim) => void): ReturnType<typeof yardsOf> => yardsOf(whole(plot), ask, (t) => step(0, t)),
  /** the map's streets and houses, set right beside each other (lines.ts) */
  lines: async ({ plot }: { plot: Sent }): Promise<Lines> => linesOf(whole(plot), 512),
  /** the ground under the streets (roads-ground.ts) */
  level: levelOf,
  /** some of the lines along which it ends, as kerbs run on them (roads-kerbs.ts) */
  edges: edgesOf,
  /** the trees (trees.ts); of the map it needs those that somebody drew and the streets */
  trees: async ({ plot, on, sat, barred, stood }: { plot: Sent; on: Soil; sat: Seen | null; barred: number[][][]; stood: { trees: number[][]; covers: number; laser?: number } | null }): Promise<ReturnType<typeof trees>> => trees(whole(plot), on, [sat], barred, stood),
  /** great buildings by rule (great/find.ts); the masons' books are only opened where there is one */
  great: async (all: { site: Site; fine: 0 | 1 | 2 }[]): Promise<Stands[]> => { const { raise } = await import('./great/index'); return raised(all, raise); },
  /** the streets' tar (roads-tar.ts) */
  tar: tarOf,
  /** the houses of the paper model a visitor watches meanwhile (paper.ts) */
  blocks: async (ask: Parameters<typeof housed>[0]): Promise<ReturnType<typeof housed>> => housed(ask),
  /** the ground past the near square and the far rings' water; its pictures are asked of whoever is free (make.ts) */
  afar: async ({ plot, month, mid, sat, held, houses: roofs }: AfarAsk): Promise<Afar> => {
    const [far, last, wide] = await beyond({ lat: plot.lat, lon: plot.lon, month }), p = whole(plot);
    const water = waterAfar(p, held, [far, last].map((l) => l.filter((s) => s.layer === 'water' && !lidded(p, s))), [sat, wide]);
    const g = ground(p, [[], ...[unpack(mid), far, last].map(bared)], [sat, sat, wide, wide], [null, ...held.wet.slice(1)], null, roofs, 1, 4);
    return { ...g, water, wet: held.wet, heights: p.lands.slice(2).map((l) => l.h), points: far.filter((s) => s.kind === 1) };
  },
};
export type Jobs = typeof JOBS;
export type Job = keyof Jobs;
export type Ask<J extends Job> = Parameters<Jobs[J]>[0];
export type Got<J extends Job> = Awaited<ReturnType<Jobs[J]>>;
/** Has a job done by whoever is free. */
/** what a job hands over before it is done */
export type Sooner<J extends Job> = Parameters<Jobs[J]> extends [unknown, (done: number, part?: infer P) => void] ? P : never;
export type Lend = <J extends Job>(job: J, ask: Ask<J>, step?: (done: number, part?: Sooner<J>) => void) => Promise<Got<J>>;
/** Does it on the spot. */
export const here: Lend = <J extends Job>(job: J, ask: Ask<J>, step: (done: number, part?: Sooner<J>) => void = () => undefined): Promise<Got<J>> => (JOBS[job] as unknown as (a: Ask<J>, s: typeof step) => Promise<Got<J>>)(ask, step);
