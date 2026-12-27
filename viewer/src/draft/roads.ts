// THE STREETS OF A DRAFT, all of them from the map: the ground laid level under them, kerbs and pavements, the tar and what is painted
// on it, squares and paved lanes, plain bridges, what stands along them, and good places to stand. The files are those of paving.ts,
// carriage.ts and bridges.ts; the rules are the builder's (paving.py, lanes.py, carriage.py, markings.py, squares.py).
import { EARTHEN } from './ground';
import { bared, cuts, hold, offCut, middle, parting, shelves, terraces, type Hold } from './hold';
import { ended, flights, ramped, stairs } from './stairs';
import type { WorldDoc } from '../load';
import type { PavingDoc } from '../paving';
import type { RoadLook, TrafficLook } from '../road-doc';
import { turn as turn_, GALLERIES, dice, told, type Files, type Part, type Plot, type Shape, wiresOf } from './plot';
import { ruins } from './doubt';
import { ramparts } from './ramparts';
import { ashore, climbable, decks, settle, shy, slim, spans, wetness, yielding } from './roads-decks';
import { Field, contours, fill } from './roads-field';
import { underfoot } from './sink';
import { COBBLE, GRAVEL, PAVING, area, even, levelAsk, madeOf, might, raked, yields, surface, type Level, type LevelAsk } from './roads-ground';
import { COBBLES, LAID, POINT, SETTS, STONE, TAR, bareStone, edgesAsk, fromOrbit, grates, greens, joints, kerbed, kerbs, mended, lanes, pave, ramps, setts, shared, squares, without, type Drawn, type EdgesAsk, type Kerbs, type Square, pick } from './roads-kerbs';
import { CAST, CARRIAGE, Files as Filed, type Habit, Houses, quarter, LOOSE, Line, WALK, habit, knotsOf, lengthOf, roadsOf, section, trodden, waysOf, type Road, type Way, crossovers, trimmed } from './roads-net';
import { markings } from './roads-paint';
import { pitches } from './pitches';
import { fronts, type Fronts } from './fronts';
import { eased, evened, flush, laneOf, rest, type Lane, type Trim, type Yard } from './roads-rest';
import { onDecks, tarAsk, type TarAsk, type TarGot } from './roads-tar';
import { borders } from './plantings';
import { kerbless } from './carless';
import { turn } from './turn';
import { asksSky, carparks, clear } from './carparks';
import { setbacks, verges } from './verges';
import { nearby, streetThings, type Thing } from './street-things';
import { beside as edging, drives, laid as slabs, strips } from './yards';

const HALF = 512, N = 2048;
const POINTS: Record<string, string> = { street_lamp: 'lamp', bench: 'bench', traffic_signals: 'signal', fire_hydrant: 'hydrant', waste_basket: 'bin', bollard: 'bollard', bus_stop: 'stop', post_box: 'post', power_pole: 'pole', utility_pole: 'pole', power_tower: 'pylon', communication_tower: 'mast', lighthouse: 'lighthouse', flagpole: 'flag', picnic_table: 'bench', bicycle_parking: 'racks' };
/** Where a home street has a white line at most, and no kerb. */
/** Where what lies beside a street is paved or sown. In photos of 233 towns by lot the ground beside a street without a kerb was bare in 33 of 42 anywhere else, in 8 of 69 here. */
const TENDED = /^(A[DLMTUXZ]|B[AEGMNY]|C[AHYZ]|D[EK]|E[ES]|F[IOR]|G[BEGILPR]|H[KRU]|I[ELMST]|J[EP]|KR|L[ITUV]|M[CDEKOQT]|N[LOZ]|P[LRT]|R[EOSU]|S[EGIKM]|T[RW]|U[AS]|VA|XK)$/;
const NARROW = /^(JP|KR|TW)$/, KERBED = /^(FR|GB|IE|DE|NL|BE|LU|DK|SE|NO|FI|AT|CZ|PL|HU|US|CA|AU|NZ|AR|UY)$/;
const words = (s: Shape): Record<string, string> => told<Record<string, string>>(s.props, 'source_tags') ?? {};

/** How far apart the rails lie, metres, where it is not four feet eight and a half inches. */
const GAUGES: [RegExp, number][] = [[/^(IN|PK|BD|LK|AR|CL)$/, 1.676], [/^(ES|PT)$/, 1.668], [/^(IE|BR)$/, 1.6], [/^(RU|UA|BY|MD|GE|AM|AZ|KZ|UZ|KG|TJ|TM|LT|LV|EE|FI|MN)$/, 1.52], [/^(JP|TW|ID|PH|NZ|ZA|NA|ZW|ZM|BW|MZ|AO|GH|NG|SD|EC)$/, 1.067], [/^(TH|MY|MM|VN|KH|LA|UG|TZ|TN|SN|ML|BF|CI|CM|MG|BO)$/, 1]];
/** The cells of a patch that others beside it do not belong to. */
const edged = (of: Uint8Array, n: number): number[] => { const out: number[] = []; for (let c = n; c < n * (n - 1); c++) if (of[c] === 1 && (!of[c - 1] || !of[c + 1] || !of[c - n] || !of[c + n])) out.push(c); return out; };
/** What it takes to lay the yards between the pavements and the houses (roads-rest.ts), all of it fit to be sent to another worker. */
export interface YardsAsk { p: Float64Array; runs: number[][]; lanes: Lane[]; habit: Pick<Habit, 'rough' | 'foot' | 'one' | 'tint' | 'setts' | 'brick'>; base: number; yard: Yard; squares: Pick<Square, 'stone' | 'area' | 'tint' | 'way'>[] }
export const yardsOf = async (plot: Plot, { lanes, habit, base, yard, squares, ...k }: YardsAsk, told?: (t: Trim) => void): Promise<{ at: Float32Array; index: Uint32Array } | null> =>
  rest(k as Parameters<typeof rest>[0], lanes, habit, base, yard, plot.ground, (x, z) => dice(Math.floor((x + plot.frame.corner[0]) / 110), Math.floor((z + plot.frame.corner[1]) / 110), 'yard'), squares, told);
type LayYards = (o: YardsAsk, told: (t: Trim) => void) => ReturnType<typeof yardsOf>;
export type Roads = Part & { /** the files of its tar, which `doc.paving` tells of once they are there */ tar: Promise<Files>; /** where walls, fences and hedges run, along gardens and along streets on a slope: no tree stands in one */ barred: number[][][]; /** the streets one could begin in; asked for once the ground is known */ views: () => NonNullable<WorldDoc['views']>; /** sets down the few things that stand on the pavement right before the first views */ greet: (views: NonNullable<WorldDoc['views']>) => void; /** what it adds to the files when it is told the ground's classes: the kerbs once they and the classes know of the yards, and the yards when `lay` has laid them */ rest: (classes: Uint8Array, lay: LayYards) => { kerbs: Promise<Files>; yards: Promise<Files> }; surface: { half: number; n: number; of: Uint8Array }; /** the clipped hedges of front gardens */ hedges?: NonNullable<import('../load').PlantsDoc['garden']>; /** tram tracks in the open, and the streets by name */ rails: number[][]; /** the walls and hedges of gardens, each a line and its height */ screens: Fronts['screens']; /** gates that only this part of the world has, x and z by turns */ signs: number[]; named: { name: string | null; p: number[] }[] };

/** Who walks there? Photos taken on 377 streets that drafts had given pavements show one on 55 %: on 7 in 10 where a quarter of the ground is built on, on 3 in 10 at the thin edge of a
 *  town where nobody trades, and in villages outside the rich countries on 1 in 8. (A street is the same from end to end, and where the map has its pavement it has one.) In 38 towns this was not made on it is right for 66 % of 262 streets, where a pavement everywhere is for 56 %. */
export function walkable(plot: Plot, all: Road[], drive: Road[], shops: Filed<number[]>, worn: boolean): (r: Road) => boolean {
  const lots = new Filed<[number, number, number]>(60), slabs = new Filed<[number, number]>(12), streets = new Map<string, [built: number, shops: number, slabs: number, n: number]>();
  for (const b of plot.map.building ?? []) if (b.kind === 3) { const p = b.p[0], a = Math.abs(turn_(p)) / 2; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += (2 * p[i]) / p.length; z += (2 * p[i + 1]) / p.length; } if (a > 25) lots.put([x, z, a], x, z); }
  for (const r of all) if (r.sub === 'sidewalk' && !r.up && !r.deep) { const l = new Line(r.p); for (let s = 0; s < l.length; s += 4) { const q = l.at(s); slabs.put(q, q[0], q[1]); } }
  const named = (r: Road): string => (r.name ? `${r.name}|${r.cls}` : `${r.seed}`);
  for (const r of drive) {
    const l = new Line(r.p), n = Math.max(1, Math.round(l.length / 25)), of = streets.get(named(r)) ?? [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const [x, z] = l.at((l.length * (i + 0.5)) / n), near = (q: ArrayLike<number>, d: number): boolean => Math.hypot(q[0] - x, q[1] - z) < d;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF) continue; // (beyond that the houses were not asked for)
      let built = 0;
      for (const q of lots.near(x, z, 60)) if (near(q, 60)) built += q[2];
      of[0] += built / 11310; of[3]++;
      if (shops.near(x, z, 60).some((q) => near(q, 60))) of[1]++;
      if (slabs.near(x, z, r.w / 2 + 6).some((q) => near(q, r.w / 2 + 6))) of[2]++;
    }
    streets.set(named(r), of);
  }
  return (r) => {
    const [built, trades, laid, n] = streets.get(named(r))!;
    if (!n || laid > 0.4 * n) return true;
    if (plot.living !== 'country') return built >= 0.1 * n || trades > 0.5 * n;
    return built >= 0.15 * n && (!worn || trades > 0.5 * n);
  };
}

/** The walls that hold a street on its slope, for whoever looks for a place to stand: a few steps at a time, for they rise and sink. */
function tops(w: Hold, k: number): Fronts['screens'] {
  const out: Fronts['screens'] = [];
  for (let i = 0; i + 1 < w.p.length; i += 2) { const to = Math.min(i + 3, w.p.length); let up = 0; for (let j = i; j < to; j++) up = Math.max(up, w.up ? w.far[j] - w.road[j] + 0.35 : 0.8); out.push([w.p.slice(i, to), up, w.up ? 0.2 : 0.07, `hold ${k}`]); }
  return out;
}
/** Italy's old towns are floored with broad flags, each region's from its own hills: gray sandstone in Tuscany, trachyte in Venice and Bologna, black lava round Vesuvius and Etna,
 *  pale limestone in Puglia, dark stone in Genoa. Small cubes in fans are Rome's and the north's. */
const FLAGS: [RegExp, number[]][] = [[/^it-(firenze|siena|toscana|lucca)$/, [0.215, 0.208, 0.195]], [/^it-(venezia|burano|bologna)$/, [0.2, 0.193, 0.183]], [/^it-napoli$/, [0.115, 0.113, 0.112]], [/^it-(genova|liguria)$/, [0.17, 0.17, 0.168]], [/^it-(puglia|sicilia)$/, [0.38, 0.345, 0.285]]];
const flagged = (plot: Plot): number[] | null => {
  if (!plot.old || !plot.kit.paving.laid[6]) return null;
  if (plot.kit.id === 'it-sicilia' && Math.hypot(plot.frame.lat - 37.55, plot.frame.lon - 15.05) < 0.45) return [0.115, 0.113, 0.112]; // (Catania and Taormina under Etna)
  return FLAGS.find(([id]) => id.test(plot.kit.id))?.[1] ?? null;
};
/** An old town that stands on pale limestone is paved with it, and France has laid it anew in most of its own since the 1990s: warm and pale, and all but white
 *  where the sea wind and a million soles polish it. */
const bedded = (plot: Plot): number[] | null => {
  const slab = flagged(plot);
  if (slab) return slab;
  const { cc, rock } = plot.kit, kind = String((rock as { kind?: string } | null)?.kind ?? '');
  if (cc === 'PL') return [0.27, 0.254, 0.228]; // (slabs and setts of Silesian and Strzegom granite, pale with some buff in it)
  return /^(HR|ME|MT)$/.test(cc) ? [0.43, 0.405, 0.36] : cc === 'FR' && plot.frame.lon < -1 && plot.frame.lat > 46.8 ? [0.235, 0.222, 0.2] /* (Brittany and the Cotentin have no limestone: granite) */ : cc === 'FR' || (/^(IT|ES|GR|CY|PT|IL|PS)$/.test(cc) && /limestone|karst|chalk/.test(kind)) ? [0.36, 0.322, 0.262] : null;
};
/** Setts are of hard stone, granite or sandstone, whatever the town stands on: gray with some brown in it. */
const HEWN_HARD = [0.178, 0.164, 0.148];
/** How this town does it, out of how its country does: a council lays most of its streets without cars in one stone, and does not change it at every corner.
 *  Where pavements are of concrete blocks a new promenade is too: setts are for the old towns there. Rome's lanes are all of its own black setts. */
const townly = (h: Habit, plot: Plot): Habit => {
  const blocks = !plot.old && h.walk.reduce((a, q) => a + (q[0] === 5 ? q[1] : 0), 0) > 0.3 * h.walk.reduce((a, q) => a + q[1], 0), foot = h.foot.map(([stone, w]): [number, number] => [blocks && (stone === 3 || stone === 6) ? 5 : stone, w]), laid = foot.filter((q) => q[0] !== 4), all = laid.reduce((a, q) => a + q[1], 0);
  const rough = !plot.old && EARTHEN.test(plot.kit.cc);
  // (nobody washes them: what comes gray from the works is a third darker after some winters)
  const walked_ = (t: number[]): number[] => { const m = (t[0] + t[1] + t[2]) / 3; return m > 0.2 && m < 0.34 ? t.map((v) => v * 0.7) : t; };
  h = { ...h, tint: h.tint.map(walked_), sett: h.sett && walked_(h.sett) } as Habit;
  if (!laid.length) return { ...h, foot, rough };
  // (Holland has no stone: its old towns are laid with bricks set on edge, brown red to purple, lanes and quays and all. What the map calls paving stones is that; slabs a metre long lay in Delft)
  if (plot.old && plot.kit.cc === 'NL') return { ...h, brick: [0.144, 0.097, 0.083], tint: [[0.144, 0.097, 0.083]], rough, one: true, foot: [...foot.filter((q) => q[0] === 4), [5, all]] };
  const [ex, ez] = plot.frame.corner, flag = flagged(plot), known = plot.old && !flag && plot.kit.id !== 'it-lazio' /* (whatever the map calls them, Rome's are its small black setts: slabs lay in Trastevere) */ && !CAST.test(plot.kit.cc) && h.setts === SETTS && laid.some((q) => q[0] === SETTS) ? trodden(plot) : 0, small = known === SETTS, main = flag ? STONE : h.setts === COBBLES ? COBBLES : known && laid.some((q) => q[0] === known) ? known : plot.old && /sampietrini/.test(plot.kit.paving.laid[3] ?? '') ? 3 : pick(plot.old && !CAST.test(plot.kit.cc) && laid.some((q) => q[0] !== 5 && q[0] !== 0) ? laid.filter((q) => q[0] !== 5 && q[0] !== 0) : laid, dice(Math.floor(ex / 1500), Math.floor(ez / 1500), 'stone'));
  return { ...h, ...(flag ? { hewn: STONE } : {}), ...(known ? { told: true } : {}), ...(/^(BE|LU|DE|AT|CH|LI|CZ|PL|SK|HU|SI|DK|SE|EE|LV|LT)$/.test(plot.kit.cc) ? { carts: true } : {}), ...(small && !h.sett && bedded(plot) ? { sett: plot.kit.cc === 'PL' ? [0.245, 0.23, 0.206] : HEWN_HARD } : {}), rough, one: plot.old, ...(plot.old ? { tint: [bedded(plot) ?? h.tint[0]] } : {}), foot: [...foot.filter((q) => q[0] === 4), [main, 0.88 * all], ...laid.map(([stone, w]): [number, number] => [stone, 0.12 * w])] };
};
/** Two of the longest steps are done by somebody else: the tar, which nothing here asks for, and the ground under the streets, while their kerbs are drawn. */
export async function roads(plot: Plot, by: { level: (o: LevelAsk) => Promise<Level>; tar: (o: TarAsk) => Promise<TarGot>; edges: (o: EdgesAsk) => Promise<(Drawn | null)[]>; /** how many have nothing to do */ free: () => number; /** the near square lies as the streets want it: which of its cells they and the paths have, for the water beside them */ lying: (trod: () => Uint8Array) => void; /** told once the near square is leveled for the streets */ leveled: () => void; /** when `plot.seen` is there */ seen: Promise<unknown>; /** the map's streets as roads, if somebody has seen to that (lines.ts) */ mapped: Road[] | null }): Promise<Roads> {
  const { kit } = plot, look = kit.doc.roads as RoadLook, traffic = kit.doc.traffic as TrafficLook, cc = kit.cc ?? '', H = townly(quarter(habit(kit), plot), plot), files: Files = {}, doc: Partial<WorldDoc> = {};
  const houses = new Houses(plot.map.building ?? [], plot.reach), wet = wetness(plot, HALF), mapped = trimmed(by.mapped ?? roadsOf(plot, houses, HALF));
  settle(mapped, plot, wet);
  shy(mapped, plot); yielding(mapped, plot);
  for (const w of plot.shore?.walls ?? []) for (let i = 0; i + 1 < w.p.length; i++) { const [a, b, c, d] = [0, 1].flatMap((k) => [w.p[i + k][0] + w.n[i + k][0] * 1.3, w.p[i + k][1] + w.n[i + k][1] * 1.3]); houses.edges.put([a, b, c, d], Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)); }
  for (const o of plot.shore?.brooks ?? []) for (let i = 0, k = o.length - 2; i < o.length; k = i, i += 2) houses.edges.put([o[k], o[k + 1], o[i], o[i + 1]], Math.min(o[k], o[i]), Math.min(o[k + 1], o[i + 1]), Math.max(o[k], o[i]), Math.max(o[k + 1], o[i + 1]));
  await turn(); // (whatever has come in meanwhile goes on to who waits for it)
  const all = climbable(ashore(mapped, plot), plot.ground);
  // (gravel within a stone's throw of a stream is drawn as what the stream has laid there: an alley in a town is no river bed, and neither is a road that cars drive on: Vermont's lay under loose stones as big as heads)
  for (const r of all) if (!r.rail && (plot.living !== 'country' || CARRIAGE.has(r.cls)) && madeOf(r) === GRAVEL) {
    const l = new Line(r.p), n = Math.max(1, Math.round(l.length / 15));
    if (Array.from({ length: n + 1 }, (_, i) => l.at((l.length * i) / n)).some(([x, z]) => [15, 40, 70].some((d) => [0, 1, 2, 3, 4, 5, 6, 7].some((a) => wet(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d))))) r.said = new Set(['dirt', ...r.said]);
  }
  if (plot.living === 'city') for (const r of all) if (/^(footway|steps|path)$/.test(r.cls) && !r.sub && !r.up && !r.deep) { // an alley, if walls stand close on both sides of most of it
    const l = new Line(r.p), n = Math.max(1, Math.round(l.length / 6));
    let close = 0;
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * l.length, [x, z] = l.at(s), [u, v] = l.way(s); if (houses.ray(x, z, -v, u, 6) < 6 && houses.ray(x, z, v, -u, 6) < 6) close++; }
    r.alley = close > 0.6 * n;
  }
  slim(all); shy(all, plot);
  if (kerbless(plot.frame.lat, plot.frame.lon)) for (const r of all) if (!r.rail && !r.up && !r.deep && r.cls !== 'service' && CARRIAGE.has(r.cls)) { r.cls = 'living_street'; r.w = Math.min(r.w, 5.2); }
  const drive = all.filter((r) => !r.rail && CARRIAGE.has(r.cls) && !r.deep), loose = (r: Road): boolean => ![0, 7].includes(madeOf(r)) ? false : true;
  // (a one-way street of three metres has kerbs too, if there is room beside it for somebody to walk; in an old town much room, or it is a lane for all)
  // (Paris, London or Hamburg are old too, but a street of tar there has kerbs wherever a foot fits beside it)
  const tarred = KERBED.test(cc);
  const worn = !TENDED.test(cc);
  const roomy = (r: Road): boolean => {
    const stony = [...r.said].some((v) => v in LAID);
    if ((plot.old && stony) || r.w < 3.1 || r.w >= 4.6 || r.cls === 'motorway' || NARROW.test(cc)) return r.w >= 4.6;
    const l = new Line(r.p), n = Math.max(1, Math.round(l.length / 12));
    let far = 0;
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * l.length, [x, z] = l.at(s), [u, v] = l.way(s); if (houses.ray(x, z, -v, u, 9) + houses.ray(x, z, v, -u, 9) > r.w + (plot.old && !(tarred && madeOf(r) === 0) ? 5 : 2.6)) far++; }
    return far > 0.6 * n;
  };
  const shops = new Filed<number[]>(24);
  for (const q of plot.map.place ?? []) if (q.kind === 1) shops.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
  const trade = (r: Road): number => { const l = new Line(r.p), met = new Set<number[]>(); for (let s = 0; s < l.length; s += 10) { const [x, z] = l.at(s); for (const q of shops.near(x, z, 18)) if (Math.hypot(q[0] - x, q[1] - z) < 18) met.add(q); } return met.size / Math.max(0.6, l.length / 100); };
  if (plot.living === 'suburb') { // where the map has a pavement of its own beside a street, that street has one
    const steps = new Filed<[number, number]>(12);
    for (const r of all) if (r.cls === 'footway' && !r.up && !r.deep) { const l = new Line(r.p); for (let s = 0; s < l.length; s += 4) { const q = l.at(s); steps.put(q, q[0], q[1]); } }
    plot.walked = new Set(drive.filter((r) => {
      const l = new Line(r.p), n = Math.max(1, Math.round(l.length / 8));
      let met = 0;
      for (let i = 0; i < n; i++) { const [x, z] = l.at((l.length * (i + 0.5)) / n); if (steps.near(x, z, r.w / 2 + 5).some(([a, b]) => { const d = Math.hypot(a - x, b - z); return d > r.w / 2 && d < r.w / 2 + 5; })) met++; }
      return met > 0.45 * n;
    }).map((r) => +r.seed.toFixed(4)));
  }
  const strolled = walkable(plot, all, drive, shops, worn);
  for (const r of drive) {
    r.kerbed = strolled(r) && !['service', 'living_street', 'unknown'].includes(r.cls) && !r.up && !r.country && (NARROW.test(cc) && /^(residential|unclassified)$/.test(r.cls) ? r.w >= 6.2 : roomy(r)) && !!WALK[r.cls] && ![...r.said].some((v) => LOOSE.has(v));
    r.lawn = r.kerbed && edging(r, plot) !== 'walk';
    const shops_ = trade(r);
    if (shops_ > 1.5) r.full = +Math.min(0.82, 0.5 + 0.05 * shops_).toFixed(2);
    r.x = section(r, traffic, r.kerbed || !r.country, shops_);
  }

  const over_ = crossovers(drive);

  // ---- ways, and the ground under them
  const ways = waysOf(drive, look, plot.kit.cc === 'PH'), low = ways.filter((q) => !q.roads[0].r.up), high = ways.filter((q) => q.roads[0].r.up), knots = knotsOf(ways, HALF);
  const onFoot = waysOf(all.filter((r) => !r.up && !r.deep && !r.rail && (r.cls === 'pedestrian' || r.cls === 'steps' || r.alley)), look);
  // (a path along a hillside is a shelf in it too)
  // (what the map calls a sidewalk is one of its own, too, where it leaves its street behind: Coit Tower's went up a bank, and nobody paves a bank)
  const kerbs_ = new Filed<Way>(16);
  for (const q of low) if (q.kerbed) for (let s = 0; s <= q.line.length; s += 6) { const [x, z] = q.line.at(s), d = q.half + 9; kerbs_.put(q, x - d, z - d, x + d, z + d); }
  const apart = (r: Road): Road[] => {
    if (!/sidewalk/.test(r.sub)) return [r];
    const l = new Line(r.p), m = Math.max(1, Math.round(l.length / 4)), own = Array.from({ length: m + 1 }, (_, i) => { const [x, z] = l.at((l.length * i) / m); return !kerbs_.at(x, z).some((q) => q.line.near(x, z).d - q.half < 5.5); }), out: Road[] = [];
    for (let a = 0; a <= m; a++) if (own[a]) { let b = a; while (b < m && own[b + 1]) b++; if (b - a > 1) out.push({ ...r, joins: [], p: Array.from({ length: b - a + 1 }, (_, i) => l.at((l.length * (a + i)) / m)).flat() }); a = b; }
    return out;
  };
  const paths = waysOf(all.filter((r) => !r.up && !r.deep && !r.rail && !r.alley && ['footway', 'path', 'bridleway', 'track', 'cycleway'].includes(r.cls) && r.sub !== 'crosswalk').flatMap(apart), look);
  const afoot = [...onFoot, ...paths], leveling = by.level(levelAsk(low, afoot, plot.lands, houses.rings, plot.living === 'country' ? [] : squares(plot, H, HALF).filter((q) => q.area > 60 && q.area < 6e4).map((q) => q.p), H.wide, !plot.old && (plot.kit.kind === 'country' || plot.living !== 'city'), plot.shore?.wet ?? null));
  leveling.catch(() => null); // (it is awaited below)

  await turn();
  // ---- where the tar ends, and the kerbs along it: none of that asks how high anything lies
  const stoneOf = new Map<Way, number>();
  for (const q of low) { const s = loose(q.roads[0].r) ? null : bareStone(q.roads[0].r, H, plot.kit.cc); if (s !== null) stoneOf.set(q, s); }
  const field = new Field(low, knots), sheet = field.sheet(HALF, N), solid = new Uint8Array(N * N), cells = N / (2 * HALF);
  for (const r of houses.rings) fill(r, HALF, N, (j, a, b) => { solid.fill(1, j * N + a, j * N + b + 1); });
  const inside = (x: number, z: number): boolean => { const i = Math.floor((x + HALF) * cells), j = Math.floor((z + HALF) * cells); return i >= 0 && j >= 0 && i < N && j < N && solid[j * N + i] === 1; };
  await turn();
  let K: Kerbs = { p: [], runs: [], mats: [] };
  const mouths = new Filed<[number, number, number, number, number]>(16);
  for (const r of all) if (!r.rail && CARRIAGE.has(r.cls) && (r.up || r.deep)) { const l = new Line(r.p); for (const [s, d] of [[0, 1], [l.length, -1]]) { const [x, z] = l.at(s), w = l.way(s, 1); mouths.put([x, z, w[0] * d, w[1] * d, r.w / 2], x, z); } }
  const edge = contours(sheet, HALF, N), ends = houses.edges.many, run_ = await shared(edge, field, edgesAsk(low, knots), by.free, by.edges), curbs = (lines: number[][], out: Kerbs, run: typeof run_) => kerbs(lines, field, houses, H, HALF, out, plot.living === 'suburb', (q) => (stoneOf.get(q) ?? TAR) === TAR && !loose(q.roads[0].r), (x, z, ox, oz) => { let on = false; if (mouths.many) mouths.each(x, z, 14, ([a, b, u, v, w]) => { on ||= ox * u + oz * v > 0.35 && Math.hypot(a - x, b - z) < w + 3.5; }); return on; }, onFoot.filter((q) => q.cls === 'pedestrian'), run);
  const from = curbs(edge, K, run_);

  // ---- the ground is there: bridges over it, and walls where it is held up
  const was = plot.lands[0].h.slice() as Float32Array, { h, laid: laid_, ...sway } = await leveling, say = yields(sway);
  plot.lands[0].h.set(h);
  for (let o = 0; o < laid_.length; o++) if (laid_[o]) was[o] = plot.lands[0].h[o]; // (no wall holds up the heap that a square was in the survey)
  by.lying(() => underfoot([...low, ...afoot], HALF, plot.lands[0].n));
  by.leveled();
  const over = spans(high, all.filter((r) => r.up && !r.rail && !CARRIAGE.has(r.cls)), low, plot, wet), raised = new Map<Road, (s: number) => number>();
  for (const b of over) { if (b.way) { b.way.deck = b.deck; for (const { r, at } of b.way.roads) raised.set(r, (s) => b.deck(at + s)); } else raised.set(b.road, b.deck); }
  const held = [...parting(plot, low, field, houses), ...shelves(plot, low, field, houses, was, true, afoot), ...shelves(plot, [...onFoot, ...paths.filter((q) => q.town)], field, houses, was, false, afoot)];
  const closed = (x: number, z: number): boolean => inside(x, z) || (plot.shore?.wet[Math.floor(z + HALF) * 2 * HALF + Math.floor(x + HALF)] ?? 0) === 1;
  ramped(low, plot, (x, z, q, near) => { const d = field.read(x, z, q, false), by = field.ways[field.who]; return (!!by && d < (by.kerbed ? near : by.cls === 'service' ? -9 : 1.2)) || closed(x, z); });
  flights(all, plot, (x, z) => field.read(x, z) < 2.8 || closed(x, z));
  ended(all, plot, inside);
  // (no pavement runs on past such a wall: the kerbs of all lines that come near one are drawn once more)
  if (houses.edges.many !== ends) {
    const again = edge.flatMap((p, l) => { let near = false; for (let i = 0; i < p.length && !near; i += 12) houses.edges.each(p[i], p[i + 1], 30, () => { near = true; }); return near ? [l] : []; }), now: Kerbs = { p: [], runs: [], mats: [] };
    K = mended(K, from, again, now, curbs(again.map((l) => edge[l]), now, again.map((l) => run_[l])));
  }

  // (nor does one run on in the wall between two streets)
  const cut = cuts(held);
  if (cut) K = without(K, (x, z) => offCut(cut, x, z) < cut.bare + 0.4);

  await turn();
  // ---- squares, lanes
  const curb = kerbed(K), walked = strips(K, field, plot, inside);
  const firm = low.filter((q) => !stoneOf.has(q)), hard = new Field(firm, knots, true), own = new Uint16Array(N * N), open = squares(plot, H, HALF), sq = pave(open, greens(plot, HALF), hard, houses, H, HALF, K, own, N, inside);
  const onSquare = (x: number, z: number): boolean => { const i = Math.floor((x + HALF) * cells), j = Math.floor((z + HALF) * cells); const v = i >= 0 && j >= 0 && i < N && j < N ? own[j * N + i] : 0; return v > 0 && v < 65535; };
  const strolls = waysOf(all.filter((r) => !r.up && !r.deep && !r.rail && (r.cls === 'pedestrian' || r.alley) && bareStone(r, H, plot.kit.cc) !== null), look), walks = [...stoneOf.keys(), ...strolls], stones = walks.map((q) => stoneOf.get(q) ?? bareStone(q.roads[0].r, H, plot.kit.cc)!);
  // (a few steps of a lane that came out as tar by the dice, among others that are paved, were a black patch on an old town's stones: they go with their neighbours.)
  const mids = new Map<Way, [number, number]>(), mid = (q: Way): [number, number] => { let m = mids.get(q); if (!m) mids.set(q, (m = q.line.at(q.line.length / 2) as [number, number])); return m; };
  const meets = (a: Way, b: Way): boolean => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]) < (a.line.length + b.line.length) / 2 + a.half + b.half + 1 && [[a, b], [b, a]].some(([p, q]) => [0, p.line.length].some((s) => q.line.near(...p.line.at(s)).d < q.half + 0.8));
  const scraps = (some: Way[], all_: Way[], tar: (q: Way) => boolean): { lot: Way[]; near: Way[] }[] => {
    const rest = new Set(some), out: { lot: Way[]; near: Way[] }[] = [];
    for (const q of some) if (rest.delete(q)) {
      const lot = [q];
      for (let i = 0; i < lot.length; i++) for (const o of rest) if (meets(lot[i], o)) { rest.delete(o); lot.push(o); }
      const near = all_.filter((o) => !lot.includes(o) && lot.some((v) => meets(v, o)));
      // (the way from a street of tar over its pavement to a paved lane is the beginning of the lane)
      if (!near.some(tar) && (near.length || !lot.some((v) => { for (let s = 0; s <= v.line.length; s += 1.5) if (hard.read(...v.line.at(s)) < 0.8) return true; return false; }))) out.push({ lot, near });
    }
    return out;
  };
  {
    const of = new Map(walks.map((q, k) => [q, k])), black = (q: Way): boolean => stones[of.get(q)!] === TAR;
    for (const { lot, near } of scraps(walks.filter((q) => black(q) && q.line.length < 45 && ![...q.roads[0].r.said].some((v) => v in LAID)), walks, black)) {
      const to = near.sort((a, b) => b.line.length - a.line.length)[0];
      if (to) for (const v of lot) { const k = of.get(v)!; stones[k] = stones[of.get(to)!]; if (stoneOf.has(v)) stoneOf.set(v, stones[k]); }
    }
  }
  // (a lane that runs onto a square is laid with it, in one stone: each in its own they met along a slanting seam across the first thing one saw)
  const tints = walks.map((q, k): number[] | undefined => {
    if (stones[k] === TAR || q.line.length > 160 || (k < stoneOf.size && kit.paving.laid[9])) return undefined; // (nobody drives on Lisbon's calçada: its streets have setts of their own)
    const count = new Map<number, number>(), n = Math.max(4, Math.ceil(q.line.length / 3));
    for (let i = 0; i <= n; i++) { const [x, z] = q.line.at((q.line.length * i) / n), a = Math.floor((x + HALF) * cells), b = Math.floor((z + HALF) * cells), v = a >= 0 && b >= 0 && a < N && b < N ? own[b * N + a] : 0; if (v > 0 && v < 65535) count.set(v - 1, (count.get(v - 1) ?? 0) + 1); }
    const most = [...count].sort((a, b) => b[1] - a[1])[0], to = most && open[most[0]];
    if (!to?.tint || to.stone === TAR || to.area < 150) return undefined;
    stones[k] = to.stone;
    return to.tint;
  });
  const bands: Kerbs = { p: [], runs: [], mats: [] }, flag = [STONE, SETTS].find((k) => kit.paving.laid[k]) ?? -1;
  const first = K.runs.length, laid = lanes(walks, stones, (x, z) => onSquare(x, z) || hard.read(x, z) < 0.3, houses, H, HALF, K, inside, bands, flag, tints), done = new Set(laid.map((v) => walks[v.way]));
  even(K.runs.slice(first).map(([a, m]) => Array.from({ length: m }, (_, i) => K.p.slice((a + i) * POINT, (a + i) * POINT + 5))), plot.lands[0], plot.ground, say, laid.map((v) => might(walks[v.way])));
  // one that crosses a square is part of it
  const lost = new Set(low.filter((q) => { if (!stoneOf.has(q) || done.has(q)) return false; let n = 0; const L = q.line.length; for (let i = 0; i < 12; i++) if (onSquare(...q.line.at((L * (i + 0.5)) / 12))) n++; return n >= 5; }));
  const said = firm.filter((q) => q.kerbed && [...q.roads[0].r.said].some((v) => /paving_stones|sett|cobble/.test(v)));
  // A lane nobody could pave from wall to wall is a drive, and tarred as one.
  const bare = new Set(said), tarry = (q: Way): boolean => !bare.has(q) && !loose(q.roads[0].r) && !(stoneOf.has(q) && (done.has(q) || lost.has(q) || [COBBLE, PAVING].includes(madeOf(q.roads[0].r)))), met = new Filed<Way>(16);
  // (and a few steps of one among others that could be are a part of what lies round them)
  const patched: Way[] = [];
  for (const { lot, near } of scraps(low.filter((q) => stoneOf.has(q) && q.line.length < 45 && tarry(q)), low.filter((q) => stoneOf.has(q)), tarry)) if (near.length || lot.reduce((a, v) => a + v.line.length, 0) < 12 || lot.some((v) => [0, v.line.length].some((s) => onSquare(...v.line.at(s))))) for (const v of lot) { if (!lost.has(v)) patched.push(v); lost.add(v); }
  const tars = low.filter(tarry);
  for (const q of tars) if (q.kerbed) for (let s = 0; s <= q.line.length; s += 6) { const [x, z] = q.line.at(s); met.put(q, x - 12, z - 12, x + 12, z + 12); }
  setts(said, H, HALF, K, (x, z, dx, dz) => met.at(x, z).reduce((most, q) => { const n = q.line.near(x, z), [ux, uz] = q.line.way(n.s); return Math.abs(ux * dx + uz * dz) < 0.75 ? Math.max(most, q.half - n.d) : most; }, 0), EARTHEN.test(kit.cc));
  joints(K, houses);
  // (whatever leaves the street there, on wheels or on foot, leaves by a gap between the beds)
  const across = new Filed<Line>(16), crossed = new Filed<ArrayLike<number>>(8);
  for (const s of plot.map.infrastructure ?? []) if (s.kind === 1 && /^(crossing|bus_stop|traffic_signals|platform)$/.test(String(s.props.class))) crossed.put(s.p[0], s.p[0][0], s.p[0][1]);
  for (const r of all) if (!r.deep && !r.up && !r.kerbed && !r.rail && r.sub !== 'sidewalk') { const l = new Line(r.p); for (let s = 0; s <= l.length; s += 6) { const [x, z] = l.at(s); across.put(l, x - 6, z - 6, x + 6, z + 6); } }
  const passed = (x: number, z: number, u: number, v: number): boolean => across.at(x, z).some((l) => { const n = l.near(x, z), w = l.way(n.s); return n.d < 2.6 && Math.abs(w[0] * u + w[1] * v) > 0.6; }) || crossed.near(x, z, 5.5).some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 30), strip = verges(K, field, plot, passed, first);
  const drive_ = drives(plot, plot.yards ?? {}, field, K, sq, HALF, H.high, inside);
  { const more = drives(plot, over_, field, K, sq, HALF, H.high, inside); drive_.mouths.push(...more.mouths); drive_.rings.push(...more.rings);
    // (they are nobody's yard, to be laid once more)
    for (const r of [...walked, ...drive_.rings]) fill([r], HALF, N, (j, a, b) => { for (let o = j * N + a; o <= j * N + b; o++) own[o] ||= 65535; }); }

  await turn();
  // ---- the tar, and what is painted on it
  const decked = [...tars, ...high];
  const points = (plot.map.infrastructure ?? []).filter((s) => s.kind === 1 && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < HALF - 3), lights = points.filter((s) => s.props.class === 'traffic_signals' || words(s).crossing === 'traffic_signals').map((s): [number, number] => [s.p[0][0], s.p[0][1]]);
  const main = new Filed<Way>(16), marked = decked.filter((q) => !['service', 'unknown', 'living_street'].includes(q.cls));
  for (const q of marked) if (q.cls !== 'motorway') for (let s = 0; s <= q.line.length; s += 6) { const [x, z] = q.line.at(s); main.put(q, x - 7, z - 7, x + 7, z + 7); }
  const crossings: { q: Way; at: number; how: string | null; lights: boolean }[] = [];
  for (const s of points) if (s.props.class === 'crossing') {
    const t = words(s), m = t['crossing:markings'], [x, z] = s.p[0];
    if (t.crossing === 'unmarked' || t.crossing === 'no' || m === 'no') continue;
    let best: Way | null = null, at = 0, d = 6;
    for (const q of new Set(main.at(x, z))) { const v = q.line.near(x, z); if (v.d < d) { d = v.d; best = q; at = v.s; } }
    if (best) crossings.push({ q: best, at, how: m ? (['lines', 'dashes', 'dots', 'surface'].includes(m) ? 'lines' : /zebra|ladder/.test(m) ? 'zebra' : null) : null, lights: t.crossing === 'traffic_signals' });
  }
  const { rows: lines, cross } = markings([...marked, ...decked.filter((q) => !marked.includes(q))], look, traffic, cc, crossings, lights, HALF, [...new Set(laid.filter((v) => v.stone === TAR).map((v) => walks[v.way])), ...tars.filter((q) => q.town && !q.kerbed)], (q) => { const r = q.roads[0].r, laid = stoneOf.get(q) ?? bareStone(r, H, plot.kit.cc); return laid !== null && laid !== TAR; });
  ramps(K, cross.filter((c) => !c.q.deck).map((c) => [c.q, c.at]), H);
  const tarring = by.tar(tarAsk(low, tars, decked, knots, look, HALF, sheet, N, cut));
  tarring.catch(() => null); // (whoever asks for it below hears of it)

  await turn();
  // ---- the ground's classes
  // (a pavement the map has as a line of its own lies along the kerb already; in a suburb so does any path that keeps beside a street)
  // (past a broad verge it is a path of its own: with nine metres for that, the walks along Moscow's boulevards were not there at all)
  const kerbside = (r: Road): boolean => r.sub === 'sidewalk' || r.sub === 'crosswalk', loner = (r: Road): boolean => !kerbside(r) && (!!r.sub || r.cls !== 'footway' || plot.living !== 'suburb');
  // (and only where that pavement is there to be walked on: by a kerb with nothing behind it, or a gap in it, the path in the map is the only one)
  const paves = new Filed<[number, number]>(8);
  for (const [a, m] of K.runs) for (let i = a; i < a + m; i++) { const o = i * POINT, w = K.p[o + 4]; if (w > 0.9) for (const v of w > 3 ? [0.2, 0.5, 0.8] : [0.5]) { const q: [number, number] = [K.p[o] + K.p[o + 2] * w * v, K.p[o + 1] + K.p[o + 3] * w * v]; paves.put(q, ...q); } }
  const paved = (x: number, z: number): boolean => paves.near(x, z, 4).some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 16);
  const hugs = (r: Road, x: number, z: number): boolean => (kerbside(r) ? field.read(x, z) < 5.5 && !!low[field.who]?.kerbed : main.at(x, z).some((q) => q.kerbed && q.line.near(x, z).d - q.half < 5)) && paved(x, z);
  const beside = (r: Road): boolean => { if (loner(r)) return false; const l = new Line(r.p); let n = 0; for (let i = 0; i < 9; i++) if (hugs(r, ...l.at((l.length * (i + 0.5)) / 9))) n++; return (n > 7 && l.length < 60) || (n > 8 && Array.from({ length: Math.ceil(l.length / 4) }, (_, i) => hugs(r, ...l.at(i * 4))).every(Boolean)) || (kerbside(r) && n > 2 && l.length < 24); };
  // (one that leaves the street farther on is laid from there)
  const parted = (r: Road): Road[] => {
    if (loner(r)) return [r];
    const l = new Line(r.p), m = Math.max(1, Math.round(l.length / 4)), close = Array.from({ length: m + 1 }, (_, i) => hugs(r, ...l.at((l.length * i) / m)));
    const long = close.map((v, i) => { let a = i, b = i; while (close[a - 1]) a--; while (close[b + 1]) b++; return v && b - a >= (kerbside(r) ? 2 : 5); }), out: Road[] = [];
    if (!long.includes(true)) return [r];
    for (let a = 0; a <= m; a++) if (!long[a]) { let b = a; while (b < m && !long[b + 1]) b++; const p: number[] = []; for (let i = Math.max(0, a - 1); i <= Math.min(m, b + 1); i++) p.push(...l.at((l.length * i) / m)); if (p.length > (kerbside(r) ? 6 : 4)) out.push({ ...r, p }); a = b; }
    return out;
  };
  const gone = new Set([...lost].flatMap((q) => q.roads.map((v) => v.r))), of = surface(all.filter((r) => !gone.has(r) && !beside(r)).flatMap(parted), field, sheet, (q) => !lost.has(q) && !loose(q.roads[0].r) && (!stoneOf.has(q) || !done.has(q) || stoneOf.get(q) === TAR), new Set(tars.filter((q) => q.town && !q.kerbed).flatMap((q) => q.roads.map((v) => v.r))), HALF, N, worn);
  // (where nothing else is laid over those few steps they are paved all the same)
  for (const q of patched) for (let s = 0; s <= q.line.length; s += 0.25) for (let t = 0.25 - q.half; t < q.half; t += 0.25) { const [x, z] = q.line.at(s, t), i = Math.floor((x + HALF) * cells), j = Math.floor((z + HALF) * cells), o = j * N + i; if (i >= 0 && j >= 0 && i < N && j < N && of[o] === 255) of[o] = PAVING; }
  bared(held, of, HALF, N, 0);
  for (const { stone, ring } of laid) area(of, [ring], stone === TAR ? 3 : stone === SETTS || stone >= COBBLES ? COBBLE : PAVING, HALF, N);
  slabs(of, [...walked, ...drive_.rings], HALF, N);
  for (const r of strip.rings) area(of, [r], 0, HALF, N);
  const planted = borders(plot, plot.yards ?? {}, inside, (x, z) => { const o = Math.floor(((z + HALF) * N) / (2 * HALF)) * N + Math.floor(((x + HALF) * N) / (2 * HALF)); return of[o] !== 255 || own[o] > 0; });
  if (asksSky(plot)) await by.seen;
  const parks = carparks(plot, all, K, sheet, solid, own, of, HALF, N);
  if (parks.bays.length) doc.bays = parks.bays;
  const rows = Float32Array.from([...lines, ...parks.paint, ...pitches(plot, inside)]);
  const yards_ = plot.living === 'city' ? setbacks(K, strip.first, field, plot, (x, z) => { const i = Math.floor((x + HALF) * cells), j = Math.floor((z + HALF) * cells), o = j * N + i; return i >= 0 && j >= 0 && i < N && j < N && !solid[o] && !own[o] && of[o] === 255 && sheet[o] > 0.6 && !parks.taken(x, z); }, passed) : null;
  yards_?.rings.forEach((r, i) => area(of, [r], yards_.of[i], HALF, N));
  for (const more of [strip, yards_]) if (more) { const first_ = planted.kinds.length; planted.kinds.push(...more.kinds); more.rows.forEach((v, i) => planted.rows.push(i % 7 ? v : v + first_)); }
  for (const r of planted.rings) area(of, [r], 0, HALF, N, (was) => was === 255);
  // (where a sidewalk lies against its kerb beside gardens the ground knows of it too, or a desert's bushes grow up through the slabs)
  for (const [a, m] of K.runs.slice(0, strip.first)) for (let i = a; i + 1 < a + m; i++) {
    const at = (j: number, d: number): number[] => { const o = j * POINT, w = Math.max(0, K.p[o + 4] - d); return [K.p[o] + K.p[o + 2] * w, K.p[o + 1] + K.p[o + 3] * w]; };
    if (Math.min(K.p[i * POINT + 4], K.p[(i + 1) * POINT + 4]) > 0.9) area(of, [[...at(i, 1e3), ...at(i + 1, 1e3), ...at(i + 1, 0.2), ...at(i, 0.2)]], PAVING, HALF, N, (was) => was === 255);
  }
  for (let o = 0; o < N * N; o++) if (own[o] && own[o] < 65535 && of[o] !== 3) of[o] = open[own[o] - 1].stone === SETTS || open[own[o] - 1].stone >= COBBLES ? COBBLE : PAVING;

  // ---- what the page reads
  Object.assign(files, { 'p_kerbs.gzb': new Float32Array([...K.p, ...bands.p]), 'p_paint.gzb': rows });
  const kinds = kit.paving.laid, used = new Set([...K.runs, ...bands.runs].map((r) => r[2])), some = kinds.findIndex(Boolean);
  for (let i = 5; i < sq.at.length; i += 9) used.add(sq.at[i]);
  const instead = (k: number): number => (kinds[k] || some < 0 ? k : k >= COBBLES && kinds[SETTS] ? SETTS : kinds[STONE] ? STONE : some);
  for (const r of K.runs) r[2] = instead(r[2]);
  for (let i = 5; i < sq.at.length; i += 9) sq.at[i] = instead(sq.at[i]);
  const want = new Set(['pave-asphalt', 'pave-concrete', ...[...used].map((k) => kinds[instead(k)])]);
  const paving: PavingDoc = { laid: kinds, points: (K.p.length + bands.p.length) / POINT, kerbs: 'p_kerbs.gzb', runs: [...K.runs, ...bands.runs.map((r) => [r[0] + K.p.length / POINT, ...r.slice(1)])], strips: rows.length / 12, paint: 'p_paint.gzb', mats: K.mats.map((m) => m.map((v) => +v.toFixed(3))), skins: { steep: kit.paving.skins.steep, list: (kit.paving.skins.list as { id: string }[]).filter((s) => want.has(s.id)) as NonNullable<PavingDoc['skins']>['list'] } };
  const drains = bands.runs.flatMap((r) => grates(bands.p, r[0], r[1], r[13]));
  if (drains.length) paving.drains = drains;
  if (sq.index.length) { paving.squares = { points: sq.at.length / 9, at: 'p_squares.gzb', index: 'p_squares_i.gzb' }; files['p_squares.gzb'] = new Float32Array(sq.at); files['p_squares_i.gzb'] = new Uint32Array(sq.index); }
  const tar = tarring.then((got): Files => {
    if (!got.index.length) return {};
    onDecks(got, decked);
    paving.carriage = { points: got.at.length / 11, at: 'p_road.gzb', index: 'p_road_i.gzb', streets: got.streets };
    return { 'p_road.gzb': got.at, 'p_road_i.gzb': got.index };
  });
  tar.catch(() => null);
  doc.paving = paving;
  if (plot.living !== 'city') { eased(K, of, N, solid, plot.lands[0], [...walked, ...drive_.rings]); flush(K, of, N, plot.lands[0]); } else { held.push(...terraces(K, of, N, solid, plot, houses, PAVING)); evened(K, of, N, solid, plot.lands[0], [...held.flatMap((w) => w.p), ...(plot.shore?.walls ?? []).flatMap((w) => w.p)]); }
  { // ---- whatever is paved or tarred, as even as those who laid it leave it
    const land = plot.lands[0], m = land.n, mine = new Uint8Array(m * m), wet_ = plot.shore?.wet, cell = (x: number, z: number): number => { const i = Math.floor((x + HALF) / land.cell), j = Math.floor((z + HALF) / land.cell); return i >= 0 && j >= 0 && i < m && j < m ? j * m + i : -1; };
    const spot = (o: number, d: number): number[] => [K.p[o] + K.p[o + 2] * d, K.p[o + 1] + K.p[o + 3] * d];
    for (const [first_, many] of K.runs) for (let o = first_ * POINT; o < (first_ + many - 1) * POINT; o += POINT) fill([[...spot(o, -0.3), ...spot(o, K.p[o + 4] + 0.3), ...spot(o + POINT, K.p[o + POINT + 4] + 0.3), ...spot(o + POINT, -0.3)]], HALF, m, (j, a, b) => { mine.fill(1, j * m + a, j * m + b + 1); });
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const o = Math.floor(((j + 0.5) * N) / m) * N + Math.floor(((i + 0.5) * N) / m), c = j * m + i; if (sheet[o] < 0 || (own[o] && own[o] < 65535)) mine[c] = 1; if (wet_?.[c] || solid[o]) mine[c] = 0; }
    // (a wall that parts two levels stands where it stands, and so does the end of a bridge)
    const leave = (x: number, z: number, r: number): void => { for (let b = -Math.ceil(r); b <= r; b++) for (let a = -Math.ceil(r); a <= r; a++) { const c = cell(x + a, z + b); if (c >= 0 && a * a + b * b <= r * r + 0.5) mine[c] &&= 2; } };
    for (const w of held) for (const [x, z] of w.p) leave(x, z, 1.5);
    for (const b of over) { const l = b.way?.line ?? new Line(b.road.p); for (const s of [0, l.length]) { const [x, z] = l.at(s); leave(x, z, (b.way?.half ?? b.road.w / 2) + 3); } }
    // (in a town what lies between them and the houses is paved as well, later on: with a lane laid level and that left as the survey has it there was a step half a meter high in a floor of flags)
    if (plot.living === 'city' || plot.old) for (let k = 0, rim = edged(mine, m); k < 8; k++) {
      const next: number[] = [];
      for (const c of rim) for (const e of [c - 1, c + 1, c - m, c + m]) if (e >= 0 && e < m * m && !mine[e] && !wet_?.[e]) { const o = Math.floor(((Math.floor(e / m) + 0.5) * N) / m) * N + Math.floor((((e % m) + 0.5) * N) / m); if (!solid[o] && (of[o] === 255 || of[o] === PAVING || of[o] === COBBLE)) { mine[e] = 1; next.push(e); } }
      rim = next;
    }
    raked(land, mine);
  }
  let climbs = 0, walls = 0, plots: Fronts | null = null;
  if (plot.living === 'city') { // (a pavement runs level to the edge of a quay)
    const high = new Filed<number>(8);
    for (let o = 0; o < K.p.length; o += POINT) if (K.p[o + 10] > 0.05) high.put(o, K.p[o] + K.p[o + 2] * K.p[o + 4], K.p[o + 1] + K.p[o + 3] * K.p[o + 4]);
    for (const w of plot.shore?.walls ?? []) {
      w.up = []; w.to = [];
      w.p.forEach(([x, z], i) => {
        const [u, v] = w.n[i];
        let d = 6, h = 0, to = 0;
        for (const o of high.near(x + u, z + v, 6)) { const a = K.p[o] + K.p[o + 2] * K.p[o + 4] - x, b = K.p[o + 1] + K.p[o + 3] * K.p[o + 4] - z, e = Math.hypot(a, b); if (e < d) { d = e; h = K.p[o + 10]; to = a * u + b * v; } }
        w.up!.push(h); w.to!.push(to > 1 && to < 2.2 ? to : 0);
      });
    }
  }
  const bridges = decks(over, plot, field, (draw) => { ruins(plot.map.ruin ?? [], plot, draw); ramparts(plot, all, draw); climbs = stairs(all, plot, houses, draw, HALF, (x, z) => { const d = field.read(x, z); return d < 0.25 || (d < 2 && !!low[field.who]?.kerbed); }); walls = hold(held, cc, draw); plots = fronts(plot, K, first, field, inside, draw, low.filter((q) => !q.kerbed && !loose(q.roads[0].r))); });
  const gardens = plots as Fronts | null;
  if (gardens && planted.rows.length) { const first_ = gardens.hedges?.kinds.length ?? 0; gardens.hedges = { kinds: [...(gardens.hedges?.kinds ?? []), ...planted.kinds] }; gardens.rows = Float32Array.from([...gardens.rows, ...planted.rows.map((v, i) => (i % 7 ? v : v + first_))]); }
  if (gardens?.rows.length) files['garden.gzb'] = gardens.rows;
  Object.assign(files, bridges.files); Object.assign(doc, bridges.doc);
  doc.streets = streets(all, plot, raised);
  // (where the fire brigade's water has its lid in the pavement no red pillar stands: one stood alone in the middle of Lucca's square)
  const lids = /^(IT|DE|NL|BE|GB|IE|ES|DK|SE|NO|FI|JP|CZ|SI)$/.test(plot.kit.cc);
  doc.things = points.filter((s) => String(s.props.class) in POINTS && !(lids && s.props.class === 'fire_hydrant') && !(s.props.class === 'bollard' && inside(s.p[0][0], s.p[0][1]))).map((s) => { const [x, z] = s.p[0]; return [POINTS[String(s.props.class)], +x.toFixed(2), +plot.ground(x, z).toFixed(2), +z.toFixed(2)]; });
  doc.things.push(...docks(plot));
  const stood = streetThings(K, strip.first, field, plot, trade, passed, doc.things as unknown as Thing[]);
  doc.things.push(...stood as unknown as typeof doc.things);
  // (the ground has their ballast: `ground` in roads-ground.ts)
  const tracks = all.filter((r) => r.rail && !r.up && !r.deep && !/^(tram|subway|monorail|funicular)$/.test(r.cls) && lengthOf(r.p) > 6).map((r) => r.p.map((v) => +v.toFixed(2)));
  if (tracks.length) doc.railways = { gauge: GAUGES.find(([c]) => c.test(cc))?.[1] ?? 1.435, ties: /^(US|CA|NG|KE|UG|MM|PH|BO|PE|CU)$/.test(cc) ? 'wood' : 'concrete', lines: tracks };
  doc.zebras = cross.map((c) => c.q.line.at(c.at)).map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
  if (drive_.mouths.length) doc.drives = { cars: drive_.cars.map((c) => c.map((v) => +v.toFixed(2)) as [number, number, number]), mouths: drive_.mouths.map((c) => c.map((v) => +v.toFixed(2)) as [number, number]) };
  // (whoever puts the place up needs none of these yet)
  const looks = (): NonNullable<WorldDoc['views']> => views(plot, all.filter((r) => !r.up && !r.deep && !r.rail), houses, wet, (x, z) => inside(x, z) || over.some((b) => b.line.near(x, z).d < Math.max(...b.side) + 2.5), (x, z, kerb) => { const d = field.read(x, z); return d < 0.3 && (kerb || !!low[field.who]?.kerbed); }, strip.at);
  doc.receipt = [
    ...(curb ? [{ part: 'pavements and kerbs', how: 'inferred' as const, source: 'Overture Maps', detail: `${(curb / 1000).toFixed(1)} km of kerb where the map has streets between houses; how broad and of what is the habit of the country` }] : []),
    ...(laid.length || sq.index.length ? [{ part: 'squares and lanes', how: 'inferred' as const, source: 'Overture Maps', detail: `${laid.length} lanes paved from wall to wall and ${open.length} squares with an outline on the map; the stone is what such places are laid with there unless the map says` }] : []),
    ...(rows.length ? [{ part: 'road markings', how: 'inferred' as const, source: 'Overture Maps', detail: `${cross.length} crossings, ${crossings.length} of them mapped; lanes and lines as such roads have them in this country` }] : []),
    ...(stood.length ? [{ part: 'bins, benches and bicycle stands', how: 'invented' as const, source: 'Photocopy', detail: `${stood.length} on broad pavements before shops, where the map has none, as often as the country has them` }] : []),
    ...(climbs > 1 ? [{ part: 'steps', how: 'inferred' as const, source: 'Overture Maps', detail: `${Math.round(climbs)} m of climbing on streets that the map says are stairs, and where a path meets a bank too steep to walk` }] : []),
    ...(walls > 20 ? [{ part: 'walls along the streets', how: 'inferred' as const, source: 'Overture Maps, Mapterhorn', detail: `${Math.round(walls)} m where a street crosses a slope too steep to lie on without them` }] : []),
    ...(gardens && gardens.told > 20 ? [{ part: 'hedges, fences and garden walls', how: 'mapped' as const, source: 'Overture Maps', detail: `${Math.round(gardens.told)} m where the map draws them; what the map does not say they are made of is as the country has it` }] : []),
    ...(gardens && gardens.made > 20 ? [{ part: 'front gardens', how: 'invented' as const, source: 'Photocopy', detail: `${Math.round(gardens.made)} m of low walls, hedges and fences between the houses and their streets, as is the custom there` }] : []),
    ...(bridges.boats ? [{ part: 'boats', how: 'invented' as const, source: 'Photocopy', detail: `${bridges.boats} along the quays, of the kinds that lie on such water there` }] : []),
    ...(over.length ? [{ part: 'bridges', how: 'inferred' as const, source: 'Overture Maps', detail: `${doc.decks?.length ?? 0}, plain slabs where the map has a road in the air: what they really look like is not known` }] : []),
  ];
  // once the ground is known: in a town what is paved between the pavements and the houses lies as high as they do
  const fill_ = (classes: Uint8Array, lay: LayYards): { kerbs: Promise<Files>; yards: Promise<Files> } => {
    // (where streets of stone come to one of tar the corners between them belong to neither: they are laid like the yards, or a coarse gray wedge would lie there)
    const town = plot.seen && sq.at.length ? fromOrbit(open, sq.at, own, solid, HALF, N, plot.seen) : null;
    // (a town buys its stone from one quarry: its lanes and yards too, if they were to be of the country's usual one)
    if (town && !H.brick) {
      for (const r of K.runs.slice(first)) if (H.tint.some((t) => t[0] === r[3] && t[1] === r[4] && t[2] === r[5])) for (let b = 0; b < 3; b++) r[3 + b] = town[b];
      H.tint = [town];
    }
    if (sq.index.length) (files['p_squares.gzb'] as Float32Array).set(sq.at);
    let tarred = sheet;
    if (stoneOf.size && plot.living !== 'country') {
      const tar = (q: Way): boolean => !lost.has(q) && !loose(q.roads[0].r) && (!stoneOf.has(q) || !done.has(q) || stoneOf.get(q) === TAR), by = new Field(low.filter((q) => !tar(q) && done.has(q)), []).sheet(HALF, N), own_ = new Field(low.filter(tar), []).sheet(HALF, N);
      tarred = sheet.slice();
      for (let o = 0; o < N * N; o++) if (by[o] < 6 && sheet[o] < 0.4 && own_[o] > sheet[o]) { tarred[o] = own_[o]; if (classes[o] === 3 && own_[o] > 0.4) classes[o] = PAVING; }
    }
    if (plot.living === 'country') return { kerbs: Promise.resolve({}), yards: Promise.resolve({}) };
    const yard: Yard = { of: classes, own, solid, wet: plot.shore?.walls.length ? plot.shore.wet : null, tar: tarred, half: HALF, n: N }, { rough, foot, one, tint } = H;
    let told!: (t: Trim) => void;
    const trimmed = new Promise<Trim>((f) => { told = f; });
    const laying = lay({ p: Float64Array.from(K.p), runs: K.runs, lanes: low.filter((q) => !q.kerbed && (!stoneOf.has(q) || (stoneOf.get(q) === TAR && !done.has(q))) && !loose(q.roads[0].r)).map(laneOf), habit: { rough, foot, one, tint, setts: H.setts, brick: H.brick }, base: sq.at.length / 9, yard, squares: open.map(({ stone, area, tint, way }) => ({ stone, area, tint, way })) }, told);
    const kerbs = Promise.race([trimmed, laying.then(() => trimmed)]).then(({ level, of }): Files => {
      for (const o of level) K.p[o] = 2;
      classes.set(of);
      return { 'p_kerbs.gzb': new Float32Array([...K.p, ...bands.p]) };
    });
    return { kerbs, yards: laying.then((got): Files => {
      if (!got) return {};
      paving.squares = { points: (sq.at.length + got.at.length) / 9, at: 'p_squares.gzb', index: 'p_squares_i.gzb' };
      const at = new Float32Array(sq.at.length + got.at.length), index = new Uint32Array(sq.index.length + got.index.length);
      at.set(sq.at); at.set(got.at, sq.at.length); index.set(sq.index); index.set(got.index, sq.index.length);
      return { 'p_squares.gzb': at, 'p_squares_i.gzb': index };
    }) };
  };
  const barred = [...(gardens?.lines ?? []), ...held.map((w) => { const t = middle(w); return w.p.map(([x, z], i) => [x + w.out[i][0] * t, z + w.out[i][1] * t]); }),
    // (nor in the wall of a quay, nor on the two metres of walk behind it: along York's river one grew out of both)
    ...(plot.shore?.walls ?? []).flatMap((w) => [-1.2, -0.5, 0.2, 1, 1.9].map((t) => w.p.map(([x, z], i) => [x + w.n[i][0] * t, z + w.n[i][1] * t])))];
  if (doc.bays?.length && barred.length) doc.bays = doc.bays.filter(clear(barred));
  return { files, doc, tar, views: looks, greet: (seen) => { doc.things!.push(...nearby(K, strip.first, plot, seen, passed, doc.things as unknown as Thing[]) as unknown as NonNullable<typeof doc.things>); }, rest: fill_, surface: { half: HALF, n: N, of }, hedges: gardens?.hedges ? { ...gardens.hedges, file: 'garden.gzb' } : undefined, rails: all.filter((r) => r.rail && r.cls === 'tram' && !r.deep).map((r) => r.p), screens: [...(gardens?.screens ?? []), ...held.flatMap((w, k) => tops(w, k))], barred, signs: gardens?.signs ?? [], named: drive };
}

// ------------------------------------------------------------------------------------------------ for the traffic and whoever walks

/** The map's lines with heights on them, no more points than they need; where others join there is one. */
function streets(all: Road[], plot: Plot, raised: Map<Road, (s: number) => number>): WorldDoc['streets'] {
  const out: WorldDoc['streets'] = [];
  for (const r of all) {
    const whole = r.whole ?? r; // (cars go on to the street, over the pavement)
    if (r.deep || r.rail || lengthOf(whole.p) < 2.5) continue;
    const l = new Line(whole.p), up = raised.get(r), keep = new Set([0, l.length]);
    if (r.up && !up) continue;
    for (const j of whole.joins) if (j.at > 0.5 && j.at < l.length - 0.5) keep.add(j.at);
    const thin = (i: number, j: number): void => {
      let far = 0.4, k = -1;
      const dx = l.x[j] - l.x[i], dz = l.z[j] - l.z[i], n = Math.hypot(dx, dz) || 1;
      for (let m = i + 1; m < j; m++) { const d = Math.abs((l.x[m] - l.x[i]) * dz - (l.z[m] - l.z[i]) * dx) / n; if (d > far) { far = d; k = m; } }
      if (k > 0) { keep.add(l.s[k]); thin(i, k); thin(k, j); }
    };
    thin(0, l.n - 1);
    const at = [...keep].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.05), p: number[] = [];
    at.forEach((s, i) => {
      const n = i ? Math.max(1, Math.ceil((s - at[i - 1]) / 12)) : 1;
      for (let k = i ? 1 : n; k <= n; k++) { const v = i ? at[i - 1] + ((s - at[i - 1]) * k) / n : s, [x, z] = l.at(v); p.push(+x.toFixed(2), +(up ? up(v) : plot.ground(x, z)).toFixed(2), +z.toFixed(2)); }
    });
    out.push({ c: r.cls, w: r.w, n: r.name, p, ...(r.one ? { o: r.one } : {}), ...(up ? { b: 1 as const } : {}), ...(r.apart ? { f: 1 as const } : {}), ...(r.full ? { s: r.full } : {}), ...(r.limit ? { l: r.limit } : {}), ...(r.x ? { x: r.x } : {}) });
  }
  return out;
}

/** Stations of shared bicycles, as photocopy/docks.py reads them off the map: how many docks, whose, and which way they lie where they are outlined. */
function docks(plot: Plot): NonNullable<WorldDoc['things']> {
  const out: NonNullable<WorldDoc['things']> = [], seen: number[][] = [];
  for (const s of plot.map.infrastructure ?? []) {
    if (s.props.class !== 'bicycle_rental' || !s.p[0]) continue;
    const t = words(s), p = s.p[0], sort = String(t.bicycle_rental ?? '');
    if (t.shop || /\b(shop|dropoff_point|key_dispensing_machine|dockless|floating)\b/.test(sort) || !(sort === 'docking_station' || t['ref:gbfs'] || (t.network && t.capacity))) continue;
    let x = 0, z = 0;
    for (let i = 0; i < p.length; i += 2) { x += (2 * p[i]) / p.length; z += (2 * p[i + 1]) / p.length; }
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 3 || seen.some(([a, b]) => Math.hypot(a - x, b - z) < 6)) continue;
    seen.push([x, z]);
    const n = parseInt(t.capacity ?? '', 10), name = t.network ?? t.brand ?? t.operator ?? told<{ primary?: string }>(s.props, 'names')?.primary ?? '';
    // (its longest side says how it lies: radians from south toward east)
    let long = 0, lies = 0;
    if (s.kind === 3) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz); if (d > long) { long = d; lies = (Math.atan2(dx, dz) + Math.PI) % Math.PI; } }
    out.push(['docks', +x.toFixed(2), +plot.ground(x, z).toFixed(2), +z.toFixed(2), { name, ...(n > 0 ? { n: Math.min(120, Math.max(5, n)) } : {}), ...(long > 4 && long < 90 ? { lies: [+long.toFixed(1), +lies.toFixed(3)] } : {}) }] as unknown as NonNullable<WorldDoc['things']>[number]);
  }
  return out;
}

/** Three to five good places to stand: on a street one sees along, between houses, near the spot; or in the open looking where the land does most. */
function views(plot: Plot, on: Road[], houses: Houses, wet: (x: number, z: number) => boolean, inside: (x: number, z: number) => boolean, driven: (x: number, z: number, kerb: boolean) => boolean, bed: (x: number, z: number) => [number, number] | null): NonNullable<WorldDoc['views']> {
  type Spot = { x: number; z: number; yaw: number; score: number; name: string; pitch: number };
  const all: Spot[] = [], D = 180 / Math.PI, clear = (x: number, z: number, dx: number, dz: number) => Math.min(220, houses.ray(x, z, dx, dz, 220));
  /** Whether the ground itself rises before one's eyes a few steps off: a hillside a street runs into, or in the country the hill one looks at because it is the highest thing about. */
  const banked = (x: number, z: number, u: number, v: number, eye: number): boolean => { for (let d = 1; d < 8; d++) if (plot.ground(x + u * d, z + v * d) > eye + 0.2) return true; return false; };
  // where one could stand, the likelier ones first: only those are looked out from
  const doors = (plot.map.place ?? []).filter((q) => Number(q.props.confidence ?? 0) > 0.55 && q.p[0]).map((q) => q.p[0]);
  const maybe: { r: Road; l: Line; s: number; d: number; kind: number }[] = [];
  for (const r of on) {
    if (['motorway', 'trunk'].includes(r.cls) || r.sub === 'parking_aisle' || r.sub === 'driveway') continue;
    const l = new Line(r.p);
    for (let s = Math.min(7, l.length / 2); s < l.length; s += 18) {
      const m = l.at(s), d = Math.hypot(m[0], m[1]);
      if (d < 330) maybe.push({ r, l, s, d, kind: (r.name ? 0.5 : 0) + (r.cls === 'pedestrian' || r.cls === 'living_street' ? 0.4 : CARRIAGE.has(r.cls) && r.cls !== 'service' ? 0.3 : 0) - d / 190 });
    }
  }
  // (the wires of a street hang on the side toward this way, all of it: `poles` in furniture.ts. Nobody should begin right under them)
  const wired = wiresOf(plot) > 0.25;
  // (where galleries on posts run over the pavements one stands at the kerb: a post before one's nose is all one sees of the street)
  const kerbside = plot.kit.houses.some((k) => k.family in GALLERIES || k.family === 'terrace lace') ? 0.55 : 1.4;
  for (const { r, l, s, kind } of maybe.sort((a, b) => b.kind - a.kind).slice(0, 220)) {
    const m = l.at(s);
    for (const way of [1, -1]) {
      const u = l.way(s, 3).map((v) => v * way), cars = CARRIAGE.has(r.cls), aside = r.w / 2 + 0.6, room = !r.kerbed && !inside(m[0] - u[1] * aside, m[1] + u[0] * aside) && houses.wall(m[0] - u[1] * aside, m[1] + u[0] * aside, 1.1) >= 0.9;
      // (where there is no kerb one steps out of the cars' way as far as the walls let one)
      // (nor over the wall into the river beside the street)
      const t0 = cars ? Math.max(0.9, r.kerbed ? r.w / 2 + kerbside : room ? aside : r.w / 2 - 0.7) : 0, t = t0 ? Math.min(t0, houses.room(m[0], m[1], -u[1], u[0], t0 + 0.8) - 0.8) : 0, x0 = m[0] - u[1] * t * (cars ? 1 : 0), z0 = m[1] + u[0] * t * (cars ? 1 : 0), [x, z] = bed(x0, z0) ?? [x0, z0]; // (behind the planting and not in it)
      if (inside(x, z) || wet(x, z) || driven(x, z, r.kerbed) || houses.wall(x, z, 1.1) < 0.8) continue;
      // (nor on the island between two carriageways, among its poles)
      const isle = cars && [0, 11, 22].filter((f) => { for (let k = 2; k < 14; k += 1.5) { const a = x + u[0] * f - u[1] * k, b = z + u[1] * f + u[0] * k; if (inside(a, b)) return false; if (driven(a, b, true)) return true; } return false; }).length > 1;
      // how far one sees that way, a little to the left and right of it too, and whether houses line it
      const c = Math.cos(0.12), e = Math.sin(0.12), far = Math.min(clear(x, z, u[0], u[1]), 1.5 * clear(x, z, u[0] * c - u[1] * e, u[1] * c + u[0] * e) + 30, 1.5 * clear(x, z, u[0] * c + u[1] * e, u[1] * c - u[0] * e) + 30);
      let lined = 0;
      for (let k = 1; k <= 4; k++) { const q = [x + u[0] * k * 16, z + u[1] * k * 16]; for (const f of [-1, 1]) { const q0 = houses.ray(q[0], q[1], -u[1] * f, u[0] * f, 26); lined += q0 < 15 ? 0.15 : q0 < Infinity ? 0.1 : 0; } }
      // (a wall or a roof a step away fills the picture, however far one sees past it)
      let shut = 0;
      for (let k = -4; k <= 4; k++) { const a = k * 0.16, d = clear(x, z, u[0] * Math.cos(a) - u[1] * Math.sin(a), u[1] * Math.cos(a) + u[0] * Math.sin(a)); shut += Math.max(0, 1 - d / 6) / 9; }
      // (so does a bank or the wall that holds one)
      const eye = plot.ground(x, z) + 1.62, over = (a: number, d: number): number => plot.ground(x + (u[0] * Math.cos(a) - u[1] * Math.sin(a)) * d, z + (u[1] * Math.cos(a) + u[0] * Math.sin(a)) * d) - eye;
      for (let k = -4; k <= 4; k++) for (const d of [1.8, 3.2, 5]) if (over(k * 0.16, d) > 0) { shut += Math.max(0, 1 - d / 6) / 9; break; }
      if (banked(x, z, u[0], u[1], eye)) shut += 1;
      // from a street that drops away one looks out over the town, to the hills or the water behind it
      let out = 0;
      if (far > 120 && over(0, 110) < -8) {
        let top = -9, last = 0;
        for (let d = 60; d < 9000; d *= 1.2) { const e = (over(0, d) - (d * d) / 14.7e6) / d; if (e > top) { top = e; last = d; } }
        let sea = 0;
        for (let d = 250; d < 4000; d *= 1.3) if (plot.ground(x + u[0] * d, z + u[1] * d) < plot.sea + 0.6) sea++;
        out = 0.7 * Math.max(0, Math.min(1, (last - 600) / 2500)) + 0.6 * Math.min(1, sea / 4);
      }
      // life: the shops and cafés one has before one
      let busy = 0;
      for (const q of doors) { const dx = q[0] - x, dz = q[1] - z, a = dx * u[0] + dz * u[1]; if (a > 4 && a < 60 && Math.abs(dz * u[0] - dx * u[1]) < 5 + 0.5 * a && Math.abs(dz * u[0] - dx * u[1]) < 18) busy += a < 35 ? 1 : 0.5; }
      const score = 0.95 * Math.min(1, busy / 7) - (isle ? 1.6 : 0) - (wired && (-u[1] * 0.53 + u[0] * 0.85) * (cars ? 1 : 0) > 0 ? 0.7 : 0) - 2.2 * shut + 1.6 * Math.min(1, far / 110) + 1.3 * lined + out + kind - (far < 25 ? 1.5 : 0) - ((way > 0 ? l.length - s : s) < 20 ? 0.4 : 0) + 0.25 * dice(plot.seed, Math.round(x), Math.round(z));
      const ahead = Math.min(far, 60), slope = Math.atan2(plot.ground(x + u[0] * ahead, z + u[1] * ahead) - plot.ground(x, z), ahead) * D;
      // (with shops at one's shoulder one looks a little across the street: the other side of it comes in, and the sign overhead goes out)
      const beside = cars ? houses.ray(x, z, -u[1], u[0], 12) : 12, across = cars ? houses.ray(x, z, u[1], -u[0], 40) : 0, turned = beside < 6 && across > 9 ? 10 * Math.min(1, (6 - beside) / 2.5) * Math.min(1, (across - 9) / 4) : 0;
      all.push({ x, z, yaw: +((Math.atan2(u[0], -u[1]) * D - turned + 720) % 360).toFixed(1), score, name: r.name ? `Along ${r.name}` : 'Along the road', pitch: Math.max(-12, Math.min(14, slope * 0.7 + 3.2)) });
    }
  }
  // beside a quay, along the water and a little out over it: what a town on a canal, a river or a harbour is known by
  const named = (plot.map.water ?? []).flatMap((q) => { const n = told<{ primary?: string }>(q.props, 'names')?.primary; return n ? q.p.map((p) => ({ n, p })) : []; }), called = (x: number, z: number): string => {
    let best = 40, name = '';
    for (const { n, p } of named) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p[i] + dx * t - x, p[i + 1] + dz * t - z); if (d < best) { best = d; name = n; } }
    return name;
  };
  // (the quay's own edge stops who walks, not who looks)
  const seen = (x: number, z: number, u: number, v: number): number => { let k = 3; while (k < 200 && !inside(x + u * k, z + v * k)) k += 3; return k; };
  for (const w of plot.shore?.walls ?? []) for (let i = 2, last = -99, run = 0; i + 2 < w.p.length; i++) {
    run += Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]);
    const out = w.n[i].map((v) => -v), x = w.p[i][0] - out[0] * 1.7, z = w.p[i][1] - out[1] * 1.7, d = Math.hypot(x, z);
    if (d > 260 || run - last < 12 || inside(x, z) || wet(x, z) || driven(x, z, true) || houses.wall(x, z, 1.1) < 1) continue;
    last = run;
    for (const way of [1, -1]) for (const lean of [0.13, 0.32]) { // (down a canal, or out over a harbour)
      const c = Math.cos(lean), e = Math.sin(lean), u = [-out[1] * way * c + out[0] * e, out[0] * way * c + out[1] * e];
      // how much of what lies before one is water, to the left and right of the way one looks, and what stands behind it
      let sea = 0, lined = 0;
      for (const a of [-0.2, 0, 0.2]) { const v = [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[1] * Math.cos(a) + u[0] * Math.sin(a)]; for (let k = 1; k <= 10; k++) sea += wet(x + v[0] * k * 7, z + v[1] * k * 7) ? 1 / 30 : 0; const h = seen(x, z, v[0], v[1]); lined += h > 25 && h < 200 ? 1 / 3 : 0; }
      const far = seen(x, z, u[0], u[1]);
      if (sea < 0.4 || far < 30) continue;
      // (a boat is what one came for, but not its cover over half the picture)
      if (plot.shore?.moored?.some(([a, b, L]) => { const f = (a - x) * u[0] + (b - z) * u[1], s = Math.abs((b - z) * u[0] - (a - x) * u[1]); return f > -1 && f < 6 + L / 2 && s < f * 0.9 + 3; })) continue;
      all.push({ x, z, yaw: (Math.atan2(u[0], -u[1]) * D + 360) % 360, score: 2 + 1.6 * Math.min(1, sea / 0.7) + 0.5 * Math.min(1, far / 90) + 0.5 * lined - d / 150 + 0.25 * dice(plot.seed, Math.round(x), Math.round(z)), name: '', pitch: 1 });
    }
  }
  for (const v of all) if (!v.name) { const n = called(v.x, v.z); v.name = n ? `Beside ${n}` : 'Beside the water'; }
  all.sort((a, b) => b.score - a.score);
  // of two streets as good as each other the one with sun on its fronts, and rather with the sun behind one than before one
  if (plot.sun && plot.sun.alt > 3) {
    const tops = (plot.map.building ?? []).map((b) => Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2).filter((v) => v > 2).sort((a, b) => a - b), high = tops[tops.length >> 1] ?? 6;
    const az = plot.sun.az / D, su = Math.sin(az), sv = -Math.cos(az), climb = Math.tan(plot.sun.alt / D), open = (x: number, z: number, up: number): number => (up + Math.min(80, houses.ray(x, z, su, sv, 80)) * climb > high ? 1 : 0);
    for (const v of all.slice(0, 80)) {
      const a = v.yaw / D, u = [Math.sin(a), -Math.cos(a)];
      let lit = 0, of = 0;
      for (const d of [6, 14, 24, 38]) {
        const x = v.x + u[0] * d, z = v.z + u[1] * d;
        lit += open(x, z, 0); of++;
        for (const f of [-1, 1]) {
          const px = -u[1] * f, pz = u[0] * f, w = houses.ray(x, z, px, pz, 26);
          if (w < Infinity) { of++; if (px * su + pz * sv < -0.1) lit += open(x + px * (w - 0.3), z + pz * (w - 0.3), Math.min(5, high * 0.6)); }
        }
      }
      v.score += 0.8 * (lit / of) - 0.2 * (u[0] * su + u[1] * sv);
    }
    all.sort((a, b) => b.score - a.score);
  }
  const got: Spot[] = [], shore = all.find((v) => v.name.startsWith('Beside '));
  // (many more than are shown: which of them make a picture is known once the houses, walls and trees stand; `chosen` in make.ts)
  // (no more than nine of one street and nine of all the quays, as long as there are others: in Manila all of them lay on one avenue between two colleges and along a ditch)
  const from = new Map<string, number>(), of_ = (v: Spot): string => (v.name.startsWith('Beside ') ? 'Beside' : v.name);
  for (const most of [9, 36]) for (const v of all) {
    if (got.length >= 36) break;
    const n = from.get(of_(v)) ?? 0;
    if (n >= most || !got.every((g) => Math.hypot(g.x - v.x, g.z - v.z) > 14 || Math.abs(((g.yaw - v.yaw + 540) % 360) - 180) > 60)) continue;
    got.push(v); from.set(of_(v), n + 1);
  }
  if (shore && !got.some((v) => v.name.startsWith('Beside '))) got.push(shore);
  // in the open: where the land rises or falls the most, off water and out of houses
  for (const [x0, z0] of [[0, 0], [60, 20], [-50, 70], [20, -90], [-110, -30], [150, 120]]) {
    if (got.length >= 3) break;
    if (inside(x0, z0) || wet(x0, z0) || got.some((g) => Math.hypot(g.x - x0, g.z - z0) < 40)) continue;
    const y = plot.ground(x0, z0) + 1.62;
    let best = -Infinity, yaw = 0, pitch = 0;
    for (let a = 0; a < 360; a += 10) {
      if (got.some((g) => Math.abs(((a - g.yaw + 540) % 360) - 180) < 50)) continue;
      const u = Math.sin(a / D), v = -Math.cos(a / D);
      let top = -90, up = 0, seen = 0;
      for (let d = 30; d < 28000; d *= 1.16) { const e = Math.atan2(plot.ground(x0 + u * d, z0 + v * d) - y - (d * d) / 14.7e6, d) * D; if (e > top) { if (top > -89) up += (e - top) * Math.min(1, d / 1500); top = e; seen = d; } }
      const score = top * 0.8 + up * 0.3 + Math.log10(seen) * 1.4 - (clear(x0, z0, u, v) < 25 ? 9 : 0) - (banked(x0, z0, u, v, y - 0.7) ? 30 : 0) - (seen < 400 ? 1.3 * Math.max(0, top - 4) : 0);
      if (score > best) { best = score; yaw = a; pitch = Math.max(-6, Math.min(14, top * 0.6)); }
    }
    got.push({ x: x0, z: z0, yaw, score: 0, name: `Looking ${'north north-east east south-east south south-west west north-west'.split(' ')[Math.round(yaw / 45) % 8]}`, pitch });
  }
  return got.map((v) => ({ name: v.name, x: +v.x.toFixed(2), z: +v.z.toFixed(2), y: +(plot.ground(v.x, v.z) + 1.62).toFixed(2), yaw: +v.yaw.toFixed(1), pitch: +v.pitch.toFixed(1), score: +v.score.toFixed(3) }));
}
