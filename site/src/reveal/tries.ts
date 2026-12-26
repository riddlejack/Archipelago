// WHERE IT ONLY MAY BE, THE BUILDINGS DECIDE: street, hills and the visitor's AI often name a few spots and can't tell which of them is right. At each of them the paper model
// is made, and the camera looked for in it (auto.ts). The right one is where the photo's lines fall on those of the houses.
import { Frame } from '../../../viewer/src/draft/frame';
import type { Top } from '../../../viewer/src/draft/maker';
import type { Paper } from '../../../viewer/src/draft/paper';
import { draft } from '../draft';
import { camera, Known, look, reads } from './auto';
import { spans } from './bridges';
import type { Guessed } from './hills';
import { tops } from './tops';

/** So many places are tried, one after the other: for each the maps of a square mile are fetched. */
const MOST = 5;
/** Whoever is farther off than this, meters, can't be helped by looking round the spot. */
const FAR = 2000;
/** So far round a spot it is looked, meters, and spots closer together than the second are one place. */
const LEAST = 100, WIDE = 300;
/** Spots that lie on one sheet of paper: the first is its middle. */
export interface Group { lat: number; lon: number; spots: { x: number; z: number; error: number }[] }
export function groups(all: Guessed[]): Group[] {
  const out: Group[] = [];
  for (const { lat, lon, error } of all) {
    if (error > FAR) continue;
    const r = Math.min(WIDE, Math.max(LEAST, 1.3 * error)), of = (g: Group) => { const [x, z] = new Frame(g.lat, g.lon).plan(lat, lon); return { x, z, error: r }; };
    const g = out.find((g) => { const { x, z } = of(g); return Math.hypot(x, z) < WIDE; });
    // (one whose whole round lies in that of another is no new spot)
    if (!g) { if (out.length < MOST) out.push({ lat, lon, spots: [{ x: 0, z: 0, error: r }] }); } else { const s = of(g); if (!g.spots.some((o) => Math.hypot(o.x - s.x, o.z - s.z) + r <= o.error * 1.15)) g.spots.push(s); }
  }
  return out;
}

/** The camera that fits at one of them (`eye`: meters over the ground there; `loose`: so far off it may be though it fits), and how surely. */
export interface Fit extends Guessed { bearing: number; pitch: number; roll: number; vfov: number; eye: number; loose: number; sure: 'yes' | 'maybe' | 'no'; score: number; /** how high it shows the houses to be */ tops: Top[]; /** meters: it was told by other photos of a sight and not by our buildings, which are looked at that far round it */ near?: number }
async function at(picture: HTMLImageElement, g: Group, lens: number[] | null, bearing: number | null, signal: AbortSignal): Promise<Fit | null> {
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
  const made = draft(g.lat, g.lon, { signal: stop, onPaper: (p) => {
    known.add(p);
    land ??= p.ground;
    houses ??= p.houses;
    streets ??= p.marks?.find((m) => m.half < 600);
    if (streets && land && !span) known.marked(span = spans(streets, height));
    if (known.whole && span) { whole(); enough.abort(); }
  } }).then(() => undefined, (e: unknown) => { if (signal.aborted) throw e; });
  await Promise.race([there, made]);
  if (signal.aborted || !known.ready) return null;
  const [first, ...also] = g.spots, r = await look(picture, known, { ...first, also, bearing, vfov: lens }, signal, () => undefined), { position: [x, y, z], yaw, pitch, roll, vfov } = r.pose, deck = (span as ((x: number, z: number) => number) | null)?.(x, z) ?? NaN;
  const frame = new Frame(g.lat, g.lon), [lat, lon] = frame.spot(x, z), line = r.sure === 'yes' && houses ? await reads(picture, signal) : null;
  return { lat, lon, tops: line ? tops(picture, line, camera(r.pose), houses!, (x, z) => { const [lat, lon] = frame.spot(x, z); return { lat, lon }; }) : [], error: Math.max(15, r.loose), bearing: ((yaw % 360) + 360) % 360, pitch, roll, vfov, eye: y - (deck === deck ? deck : height(x, z)), loose: r.loose, sure: r.sure, score: r.match + r.shape };
}

/** By so much a later place has to fit better than the likeliest: whoever named them is right with the first far more often than with the rest. */
const CLEARLY = 0.3;
/** Every place in turn, the likeliest first, until one fits for certain; else the likeliest, unless another fits clearly better. `on` is told which one is being looked at. */
export async function tries(picture: HTMLImageElement, all: Guessed[], lens: number[] | null, bearing: number | null, signal: AbortSignal, /** whether more than the lines says so */ vouched: (f: Fit) => boolean, on: (g: Group, i: number, of: number) => void): Promise<Fit | null> {
  const places = groups(all);
  let best: Fit | null = null, bar = 0;
  for (const [i, g] of places.entries()) {
    if (signal.aborted) return null;
    on(g, i, places.length);
    const t0 = performance.now(), f = await at(picture, g, lens, bearing, signal).catch((e: unknown) => { if (!signal.aborted) console.warn('not tried', e); return null; });
    console.debug('tried:', i + 1, 'of', places.length, f?.sure ?? 'nothing', f?.score.toFixed(2), Math.round(performance.now() - t0), JSON.stringify(f && [f.lat, f.lon, f.bearing, f.vfov]));
    if (f?.sure === 'yes' && (!i || vouched(f))) return f;
    if (f && !i) bar = f.score + CLEARLY;
    if (f && f.sure !== 'no' && f.score > (best ? Math.max(bar, best.score) : bar)) best = f;
    if (f && !i && f.sure !== 'no') best = f;
  }
  return best;
}
