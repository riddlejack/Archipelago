// WHERE IT ONLY MAY BE, THE BUILDINGS DECIDE: street, hills and the visitor's AI often name a few spots and can't tell which of them is right. At each of them the paper model
// is made, and the camera looked for in it (auto.ts). The right one is where the photo's lines fall on those of the houses.
import { Frame } from '../../../viewer/src/draft/frame';
import type { Top } from '../../../viewer/src/draft/maker';
import type { Paper } from '../../../viewer/src/draft/paper';
import type { Placed } from '../../../viewer/src/lineup';
import type { Begun } from '../begun';
import { draft } from '../draft';
import { camera, Known, look, reads } from './auto';
import { spans } from './bridges';
import type { Guessed } from './hills';
import { told, tops, under } from './tops';

/** Where less than this share of the photo's lines lies on the houses' and it isn't sure, a spot read off a map is trusted more (Belgrade: 4 m off, and 20 where the lines led). */
const THIN = 0.3;
/** So many places are tried, one after the other: for each the maps of a square mile are fetched. */
const MOST = 5;
/** Whoever is farther off than this, meters, can't be helped by looking round the spot. */
const FAR = 2000;
/** So far round a spot it is looked, meters, and spots closer together than the second are one place. An AI's own radius holds four times in five, and the photo is mostly in
 *  the inner half of it: looked for farther out, the lines found a better camera in the wrong street in nine of fifteen photos. */
const LEAST = 60, WIDE = 300, INNER = 0.6;
/** Spots that lie on one sheet of paper: the first is its middle. */
export interface Group { lat: number; lon: number; spots: { x: number; z: number; error: number }[]; bearing: number | null; within: number }
export function groups(all: Guessed[]): Group[] {
  const out: Group[] = [];
  for (const { lat, lon, error, from, bearing, within = 180 } of all) {
    if (error > FAR) continue;
    const r = Math.min(WIDE, error <= 100 && from !== 'street' ? error + 15 /* (a guess good to 25 m is looked for within 40, and quickly: the finder follows half as many cameras there) */ : Math.max(from ? 100 : LEAST, (from ? 1.3 : INNER) * error)), of = (g: Group) => { const [x, z] = new Frame(g.lat, g.lon).plan(lat, lon); return { x, z, error: r }; };
    const g = out.find((g) => { const { x, z } = of(g); return Math.hypot(x, z) < WIDE; });
    // (one whose whole round lies in that of another is no new spot)
    if (!g) { if (out.length < MOST) out.push({ lat, lon, spots: [{ x: 0, z: 0, error: r }], bearing: bearing !== undefined && within <= 90 ? bearing : null, within }); } else { const s = of(g); if (!g.spots.some((o) => Math.hypot(o.x - s.x, o.z - s.z) + r <= o.error * 1.15)) g.spots.push(s); }
  }
  return out;
}

/** The camera that fits at one of them (`eye`: meters over the ground there; `loose`: so far off it may be though it fits), and how surely. */
export interface Fit extends Guessed { /** nothing fits, but from the very spot that was named the lines lie best like this */ turn?: Placed | null; bearing: number; pitch: number; roll: number; vfov: number; eye: number; loose: number; sure: 'yes' | 'maybe' | 'no'; score: number; /** what share of its lines lies on the photo's */ match: number; /** how much of what fitted well looked the same way */ agree: number; /** how high it shows the houses to be */ tops: Top[]; /** of these, the house it was taken from */ own: Top[]; /** meters: it was told by other photos of a sight and not by our buildings, which are looked at that far round it */ near?: number }
async function at(picture: HTMLImageElement, g: Group, copy: Begun | null, lens: number[] | null, bearing: number | null, across: number | null, high: number | null, signal: AbortSignal): Promise<Fit | null> {
  const known = new Known(), enough = new AbortController(), stop = AbortSignal.any([signal, enough.signal]);
  let land: Paper['ground'], houses: Paper['houses'], streets: NonNullable<Paper['marks']>[number] | undefined, span: ((x: number, z: number) => number) | null = null, whole!: () => void;
  const there = new Promise<void>((f) => { whole = f; });
  const height = (x: number, z: number): number => {
    for (const l of land?.lands ?? []) {
      if (Math.max(Math.abs(x), Math.abs(z)) > l.half - 2 * l.cell) continue;
      const u = (x + l.half) / l.cell - 0.5, v = (z + l.half) / l.cell - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * l.n + i;
      return (l.h[o] * (1 - s) + l.h[o + 1] * s) * (1 - t) + (l.h[o + l.n] * (1 - s) + l.h[o + l.n + 1] * s) * t;
    }
    return 0;
  };
  // (where the whole copy is begun already, it is its paper)
  const hear = (p: Paper): void => {
    known.add(p);
    land ??= p.ground;
    houses ??= p.houses;
    streets ??= p.marks?.find((m) => m.half < 600);
    if (streets && land && !span) known.marked(span = spans(streets, height));
    if (known.whole && span) { whole(); enough.abort(); }
  }, made = copy ? copy.files : draft(g.lat, g.lon, { trial: true, signal: stop, onPaper: hear }).then(() => undefined, (e: unknown) => { if (signal.aborted) throw e; });
  copy?.hear(hear, stop);
  await Promise.race([there, made]);
  if (copy?.failed && !known.ready && !signal.aborted) return at(picture, g, null, lens, bearing, across, high, signal);
  if (signal.aborted || !known.ready) return null;
  const [first, ...also] = g.spots, start = { x: first.x, y: height(first.x, first.z) + (high ?? 0), z: first.z };
  if (high) known.high = start;
  const r = await look(picture, known, { ...first, also, bearing: bearing ?? g.bearing, bearingError: bearing === null && g.bearing !== null ? Math.max(15, g.within) : undefined, vfov: lens, across: lens ? null : across, eye: high ?? undefined }, signal, () => undefined), { position: [x, y, z], yaw, pitch, roll, vfov } = r.pose, deck = (span as ((x: number, z: number) => number) | null)?.(x, z) ?? NaN;
  // (nothing fits round about, or only a few of the photo's lines do, but the spot was read off a map: it is nearer than what they would make of it. Which way the camera looked from there, and through which lens, the lines tell better than somebody's eye)
  if (r.sure === 'maybe' && r.match < THIN && first.error <= 60) r.sure = 'no';
  const turn = r.sure === 'no' && first.error <= 60 ? await look(picture, known, { x: first.x, z: first.z, error: 3, bearing: bearing ?? g.bearing, bearingError: g.bearing === null ? undefined : Math.max(15, g.within), vfov: lens, across: lens ? null : across, eye: high ?? undefined }, signal, () => undefined) : null;
  if (turn) console.debug('turned there:', turn.sure, turn.match.toFixed(2), turn.shape.toFixed(2), JSON.stringify(turn.pose));
  const frame = new Frame(g.lat, g.lon), place = (x: number, z: number): { lat: number; lon: number } => { const [lat, lon] = frame.spot(x, z); return { lat, lon }; }, { lat, lon } = place(x, z), own = high && houses ? told(under(houses, [start, { x, y, z }]), houses, place) : [], bent = r.sure === 'no' ? [] : shown(known, r.houses, place), line = r.sure === 'yes' && houses ? await reads(picture, signal) : null;
  return { lat, lon, own, tops: [...own, ...(bent.length ? bent.filter((t) => !own.some((o) => Math.hypot(o.lat - t.lat, o.lon - t.lon) < 1e-6)) : line ? tops(picture, line, camera(r.pose), houses!, place) : [])], error: Math.max(15, r.loose), bearing: ((yaw % 360) + 360) % 360, pitch, roll, vfov, eye: y - (deck === deck ? deck : height(x, z)), loose: r.loose, sure: r.sure, score: r.match + r.shape, match: r.match, agree: r.agree, turn: turn && turn.match > 0.1 ? turn.pose : null };
}

/** The houses as the finder bent them to the photo: maps are a meter off here and there, and roofs more. */
function shown(known: Known, all: { part: number; x: number; z: number; roof: number }[], place: (x: number, z: number) => { lat: number; lon: number }): Top[] {
  const houses = known.scene.houses ?? [];
  return all.flatMap(({ part, x, z, roof }) => {
    const h = houses[part];
    if (!h) return [];
    return told(new Map([[0, h.roof + roof]]), { ring: Float32Array.from(h.ring), start: Uint32Array.of(0, h.ring.length / 2), foot: Float32Array.of(h.foot), roof: Float32Array.of(h.roof) }, place, Math.hypot(x, z) > 0.1 ? new Map([[0, [x, z]]]) : undefined);
  });
}

/** By so much a later place has to fit better than the likeliest: whoever named them is right with the first far more often than with the rest. */
const CLEARLY = 0.3;
/** Every place in turn, the likeliest first, until one fits for certain; else the likeliest, unless another fits clearly better. `on` is told which one is being looked at. */
export async function tries(picture: HTMLImageElement, all: Guessed[], lens: number[] | null, bearing: number | null, eyed: { across: number | null; high: number | null } | undefined, signal: AbortSignal, /** whether more than the lines says so */ vouched: (f: Fit) => boolean, on: (g: Group, i: number, of: number) => void, /** the copy that is begun there, if one is */ copy: (g: Group, i: number) => Begun | null): Promise<Fit | null> {
  const places = groups(all);
  let best: Fit | null = null, bar = 0, held: Fit | null = null;
  const { width: w, height: h } = picture, wide = eyed?.across && !lens ? (w > h ? (2 * Math.atan((Math.tan((eyed.across * Math.PI) / 360) * h) / w) * 180) / Math.PI : eyed.across) : null;
  for (const [i, g] of places.entries()) {
    if (signal.aborted) return null;
    on(g, i, places.length);
    const t0 = performance.now(), f = await at(picture, g, copy(g, i), lens, bearing, eyed?.across ?? null, eyed?.high ?? null, signal).catch((e: unknown) => { if (!signal.aborted) console.warn('not tried', e); return null; });
    console.debug('tried:', i + 1, 'of', places.length, f?.sure ?? 'nothing', f?.score.toFixed(2), Math.round(performance.now() - t0), JSON.stringify(f && [f.lat, f.lon, f.bearing, f.vfov]));
    // (a lens half as long and a few steps back draw nearly the same picture: whoever knows the spot to some meters knows the lens better than lines that fit nowhere well)
    if (f?.sure === 'no' && wide && all[0].error <= 100 && Math.abs(Math.log(Math.tan((f.vfov * Math.PI) / 360) / Math.tan((wide * Math.PI) / 360))) > 0.35) f.match = 0;
    if (f?.sure === 'yes' && (!i || vouched(f))) return f;
    if (f && !i) {
      bar = f.score + CLEARLY;
      held = { ...f, lat: g.lat, lon: g.lon, bearing: bearing ?? g.bearing ?? f.bearing, pitch: Math.abs(f.pitch) < 12 ? f.pitch : 0, roll: 0, vfov: wide ?? f.vfov, eye: eyed?.high ?? 1.6, loose: 0, sure: 'no', score: 0, tops: f.own, error: all[0].error };
      const { turn } = f, by = turn && g.bearing !== null ? Math.abs(((turn.yaw - g.bearing + 540) % 360) - 180) : Infinity;
      if (turn && by <= Math.max(15, g.within) && Math.abs(turn.pitch) < 35 && (!wide || Math.abs(Math.log(Math.tan((turn.vfov * Math.PI) / 360) / Math.tan((wide * Math.PI) / 360))) < 0.35)) held = { ...held, bearing: ((turn.yaw % 360) + 360) % 360, pitch: turn.pitch, roll: turn.roll, vfov: turn.vfov };
      // (from a spot read off a map it is steps to the right camera: what lies well on the photo there is nearer to it than the spot itself, also where one house alone
      // is too little to be sure of)
      const turned = g.bearing === null ? 0 : Math.abs(((f.bearing - g.bearing + 540) % 360) - 180);
      if (all[0].from === 'map' && f.match > 0.35 && f.agree > 0.6 && turned <= Math.max(15, g.within) && Math.abs(f.pitch) < 35) held = { ...f, sure: 'no' };
    }
    if (f && f.sure !== 'no' && f.score > (best ? Math.max(bar, best.score) : bar)) best = f;
    if (f && !i && f.sure !== 'no') best = f;
  }
  return best ?? held; // (nothing fits: then the place holds as it was named, and the lines move nobody away from it)
}
