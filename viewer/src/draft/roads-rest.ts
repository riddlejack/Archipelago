// WHAT LIES BETWEEN A PAVEMENT AND THE HOUSES when a town is paved there too: forecourts, corners, set-back fronts. It lies as high as the
// pavement and is laid with the same stone, or every pavement would be a dam with a hollow behind it (squares.rest in photocopy/paving.py).
import { blur, distance } from './raster';
import { BLOCKS, CONCRETE, POINT, TAR, dyed, pick, type Kerbs, type Square } from './roads-kerbs';
import { clipped, fill } from './roads-field';
import { Files, type Habit, type Way } from './roads-net';
import type { Land } from './plot';

const ASPHALT = 3, PAVING = 4, COBBLE = 12, FAR = 15;
type Laid = [stone: number, r: number, g: number, b: number];

/** What the yards and forecourts along a street without a pavement of stone are laid with: one owner tars it, the next one lays blocks. */
/** `paved`: beside a pavement of stones, where whoever has the yard cements it up to them. */
function plain(u: number, h: Pick<Habit, 'rough' | 'foot' | 'one' | 'tint' | 'setts'>, paved = false): Laid {
  if (h.rough && (paved || u < 0.86)) return u < 0.44 && !paved ? [TAR, 0.152, 0.144, 0.13] : [CONCRETE, 0.27, 0.247, 0.21];
  const other = h.foot.filter((q) => q[0] !== TAR), kind = h.one && other.length ? other[0][0] : u < 0.4 ? TAR : u < 0.72 || !other.length ? BLOCKS : u < 0.82 ? CONCRETE : pick(other, (u * 9.7) % 1);
  return [kind, ...(kind === TAR ? [0.128, 0.126, 0.124] as [number, number, number] : dyed(kind, h.tint[h.one ? 0 : Math.floor(u * 97) % h.tint.length]) as [number, number, number])];
}

/** Ground that is not laid: soil, grass, woods, sand, rock, gravel, a field, scrub. */
const SOFT = new Set([0, 1, 2, 5, 6, 7, 8, 10]);

/** What the ground is to them, n squares a side: `of` its classes, `own` which of it a square of the map covers, `solid` where houses stand, `wet` water below a quay, a square a metre, `tar` how far it is to the edge of the street's. */
export interface Yard { of: Uint8Array; own: Uint16Array; solid: Uint8Array; wet: Uint8Array | null; tar: Float32Array; half: number; n: number }
/** The streets without any pavement, by spots along them. */
export interface Lane { at: [number, number][]; mid: [number, number] }
export const laneOf = ({ line: l }: Way): Lane => ({ at: Array.from({ length: Math.max(2, Math.ceil(l.length / 4)) + 1 }, (_, i, m = Math.max(2, Math.ceil(l.length / 4))) => l.at((l.length * i) / m)), mid: l.at(l.length / 2) });

/** Where the pavements lie, what is left to be laid, and its edge. */
function measure(k: Pick<Kerbs, 'runs'> & { p: ArrayLike<number> }, { of, own, solid, wet, tar, half, n }: Yard) {
  const cells = n / (2 * half), walk = new Uint8Array(n * n);
  for (const [first, many] of k.runs) for (let i = first; i + 1 < first + many; i++) {
    const o = i * POINT, q = o + POINT, in_ = (e: number): number => Math.max(0.1, k.p[e + 4] - (k.p[e + 7] > 0.5 ? 0 : 0.45));
    fill([[k.p[o], k.p[o + 1], k.p[o] + k.p[o + 2] * in_(o), k.p[o + 1] + k.p[o + 3] * in_(o), k.p[q] + k.p[q + 2] * in_(q), k.p[q + 1] + k.p[q + 3] * in_(q), k.p[q], k.p[q + 1]]], half, n, (j, a_, b) => { walk.fill(1, j * n + a_, j * n + b + 1); });
  }
  const yard = (o: number): boolean => of[o] === PAVING && !solid[o] && !walk[o] && !own[o];
  // (a scrap of a square metre right at a kerb is the pavement's, which a corner folds there: no yard)
  const scraps = new Set<number>();
  for (const [first, many] of k.runs) for (let i = first; i < first + many; i++) {
    const a = Math.round((k.p[i * POINT] + half) * cells), b = Math.round((k.p[i * POINT + 1] + half) * cells);
    for (let q = Math.max(3, b - 3); q <= Math.min(n - 4, b + 3); q++) for (let p = Math.max(3, a - 3); p <= Math.min(n - 4, a + 3); p++) if (yard(q * n + p)) scraps.add(q * n + p);
  }
  // (and one beside a drive or a path is left over from its edge)
  for (let o = 3 * n; o < n * (n - 3); o++) if (own[o] === 65535) for (const q of [o - 1, o + 1, o - n, o + n, o - 2, o + 2, o - 2 * n, o + 2 * n]) if (yard(q)) scraps.add(q);
  const whole = (o: number): boolean => { for (let q = 0; q < 3; q++) for (let p = 0; p < 3; p++) if (!yard(o + q * n + p)) return false; return true; };
  const none = [...scraps].filter((o) => { for (let q = -2; q <= 0; q++) for (let p = -2; p <= 0; p++) if (whole(o + q * n + p)) return false; return true; });
  for (const o of none) walk[o] = 1;
  // where the ground is covered at all; its edge, smoothed; and how far in one is from it
  const all = new Float32Array(n * n), deep = new Float32Array(n * n);
  for (let o = 0; o < n * n; o++) all[o] = deep[o] = of[o] === PAVING || solid[o] || walk[o] || own[o] ? 1 : 0;
  // (up to the tar it is cut along the line of its edge, round the corners too: `tar` says how far that is)
  const edge = new Float32Array(n * n).fill(1);
  for (let o = 2 * n; o < n * (n - 2); o++) if (of[o] === ASPHALT && tar[o] < 0.4) { all[o] = 1; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) edge[o + j * n + i] = Math.min(1, tar[o + j * n + i]); }
  // (the tar just off a kerb counts too: what lies between two pavements on an island in the road is as high as they are)
  for (let o = 5 * n; o < n * (n - 5); o++) if (of[o] === ASPHALT && !deep[o]) for (const q of [2, 5]) if (walk[o - q] || walk[o + q] || walk[o - q * n] || walk[o + q * n]) { deep[o] = 1; break; }
  let shore: Float32Array | null = null;
  if (wet) { // out to a quay's edge it is as high as anywhere; the last two metres to it are the quay's own
    const w = 2 * half;
    shore = distance((o) => wet[o] > 0, w, 1, 5);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (shore[j * w + i] < 1.1) for (let b = 0; b < cells; b++) for (let a = 0; a < cells; a++) deep[(j * cells + b) * n + i * cells + a] = 1;
    blur(shore, w, 1, 1);
  }
  blur(all, n, 1, 1); blur(deep, n, 4, 1);
  // (cut along the line of the bank, not along the squares of the grid)
  if (shore) for (let j = 0, o = 0, w = 2 * half; j < n; j++) for (let i = 0; i < n; i++, o++) if (all[o]) {
    const u = Math.min(w - 1.001, Math.max(0, (i + 0.5) / cells - 0.5)), v = Math.min(w - 1.001, Math.max(0, (j + 0.5) / cells - 0.5)), a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, q = b * w + a;
    all[o] = Math.min(all[o], Math.max(0, (shore[q] * (1 - s) + shore[q + 1] * s) * (1 - t) + (shore[q + w] * (1 - s) + shore[q + w + 1] * s) * t - 1.75));
  }
  const cell = (x: number, z: number): number => { const i = Math.floor((x + half) * cells), j = Math.floor((z + half) * cells); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const smooth = (g: Float32Array, x: number, z: number): number => {
    const u = Math.min(n - 1.001, Math.max(0, (x + half) * cells - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) * cells - 0.5)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * n + i;
    return (g[o] * (1 - s) + g[o + 1] * s) * (1 - t) + (g[o + n] * (1 - s) + g[o + n + 1] * s) * t;
  };
  /** how much of a pavement's height the ground there has */
  const level = (x: number, z: number): number => Math.min(1, Math.max(0, (smooth(deep, x, z) - 0.52) / 0.33));
  return { cells, walk, yard, all, edge, cell, smooth, level };
}

/** What the pavements and the ground learn from the yards: where in `Kerbs.p` a pavement goes on level, for it meets some of them, and the classes as they are then. */
export interface Trim { level: Uint32Array<ArrayBuffer>; of: Uint8Array<ArrayBuffer> }
/** What is left over at the yards' edge is ground like that beside it. The yards themselves are laid by `rest`, from the ground as it was before. */
function trim(k: Pick<Kerbs, 'runs'> & { p: ArrayLike<number> }, habit: Pick<Habit, 'one' | 'setts' | 'brick'>, y: Yard, { walk, yard, all, cell, level }: ReturnType<typeof measure>): Trim {
  const { own, solid, n } = y, of = y.of.slice() as Uint8Array<ArrayBuffer>, meets: number[] = [];
  // a pavement goes on level where it meets some of this
  for (const [first, many] of k.runs) for (let o = first * POINT; o < (first + many) * POINT; o += POINT) if (k.p[o + 10] > 0.05 && k.p[o + 7] < 0.5) {
    const at = (d: number): [number, number] => [k.p[o] + k.p[o + 2] * (k.p[o + 4] + d), k.p[o + 1] + k.p[o + 3] * (k.p[o + 4] + d)], by_ = [0.3, 0.6, 0.9, 1.2].some((d) => { const q = cell(...at(d)); return q >= 0 && (yard(q) || (all[q] > 0.5 && !solid[q] && !walk[q])); });
    if (by_ && level(...at(0.1)) > 0.8) meets.push(o + 7); // (the squares of the yard end in teeth: one that is a hand short left a bright edge standing there)
  }
  // (what is left of a paved square outside the edge that was cut is ground like that beside it: it lay there as a rim of torn stones)
  for (let o = 6 * n; o < n * (n - 6); o++) if (of[o] === PAVING && !solid[o] && !walk[o] && !own[o] && all[o] < 0.86) {
    for (let d = 1, q: number | undefined; d < 6 && q === undefined; d++) { q = [o - d, o + d, o - d * n, o + d * n].find((e) => SOFT.has(of[e])); if (q !== undefined) of[o] = all[o] < 0.5 ? of[q] : 0; } // (under the slabs' own edge bare soil, for no grass comes up through them)
  }
  // under all that an old town has no slabs of concrete, which would show in every gap
  // (where blocks are cast it is old tar; but the pavement beside a street stays one, for nobody walks on tar: Jaipur, Cape Town and Cartagena had not one person on theirs)
  if (habit.one) { const cast = habit.setts === BLOCKS && !habit.brick; for (let o = 0; o < n * n; o++) if (of[o] === PAVING && !(cast && walk[o])) of[o] = cast ? ASPHALT : COBBLE; }
  return { level: new Uint32Array(meets), of };
}

/** The yards as squares, to go after the `base` corners there are. `lanes`: the streets without a pavement; `luck`: a number for the quarter a spot lies in, for what lies side by side was mostly laid alike.
 *  The longest single step of a draft, and nothing in it hangs on anything but this: a job for somebody else (helper.ts). */
export function rest(k: Pick<Kerbs, 'runs'> & { p: ArrayLike<number> }, lanes: Lane[], habit: Pick<Habit, 'rough' | 'foot' | 'one' | 'tint' | 'setts' | 'brick'>, base: number, y: Yard, ground: (x: number, z: number) => number, luck: (x: number, z: number) => number, squares: Pick<Square, 'stone' | 'area' | 'tint' | 'way'>[] = [], /** hears long before the rest what `trim` finds */ told?: (t: Trim) => void): { at: Float32Array; index: Uint32Array } | null {
  const { half, n, own } = y, m = measure(k, y), { cells, walk, yard, all, edge, cell, smooth, level } = m, at: number[] = [], index: number[] = [];
  told?.(trim(k, habit, y, m));
  const stand = new Files<number>(16), spots: [x: number, z: number, high: number, run: number, point: number][] = [], way: number[] = [], made: Laid[] = [];
  k.runs.forEach(([first, many, stone, r0, g0, b0], r) => {
    made.push(stone === TAR || habit.rough ? plain(luck(k.p[first * POINT], k.p[first * POINT + 1]), habit, stone !== TAR) : [stone, r0, g0, b0]);
    let u = 0, v = 0;
    for (let i = first; i < first + many; i++) {
      const o = i * POINT, a = 4 * Math.atan2(k.p[o + 3], k.p[o + 2]);
      u += Math.cos(a); v += Math.sin(a);
      // (a street laid in stone from wall to wall counts as well: what lies beside it goes on in its stone, and no higher than the ground)
      if (k.p[o + 10] > 0.05) { stand.put(spots.length, k.p[o], k.p[o + 1]); spots.push([k.p[o], k.p[o + 1], k.p[o + 10], r, o]); } else for (const d of [0, k.p[o + 4]]) { const x = k.p[o] + k.p[o + 2] * d, z = k.p[o + 1] + k.p[o + 3] * d; stand.put(spots.length, x, z); spots.push([x, z, 0, r, -1]); }
    }
    way.push(Math.atan2(v, u) / 4); // (its courses lie with most of the kerb, one way or square to it)
  });
  for (const { at: p, mid } of lanes) {
    const r = made.length, [x0, z0] = p[0], [x1, z1] = p[p.length - 1];
    for (const [x, z] of p) if (Math.max(Math.abs(x), Math.abs(z)) < half) { stand.put(spots.length, x, z); spots.push([x, z, 0, r, -1]); }
    way.push(Math.atan2(z1 - z0, x1 - x0)); made.push(plain(luck(...mid), habit));
  }
  // (and what lies far from every street, squares the map has no outline of: as they are paved there)
  const open = made.length, foot = habit.foot.filter((q) => q[0] !== TAR), OPEN = 260;
  way.push(way[0] ?? 0); made.push(habit.rough ? plain(0, habit, true) : [foot.length ? pick(foot, 0.5) : BLOCKS, ...habit.tint[0] as [number, number, number]]);
  // (all of an old town's open ground lies one way, or its courses would break along a jagged line where one street's part meets the next one's)
  if (habit.one) {
    let u = 0, v = 0;
    k.runs.forEach(([, many], r) => { u += many * Math.cos(4 * way[r]); v += many * Math.sin(4 * way[r]); });
    way.fill(Math.atan2(v, u) / 4);
  }
  const runOf = (o: number, x: number, z: number): number => (o >= 0 ? spots[o][3] : Math.max(Math.abs(x), Math.abs(z)) < OPEN ? open : -1);
  const nearest = (x: number, z: number): [number, number] => {
    const { v, d } = stand.nearest(x, z, FAR, (o) => { const s = spots[o], a = s[0] - x, b = s[1] - z; return a * a + b * b; });
    return [v ?? -1, Math.sqrt(d)];
  };
  // streets laid alike are one to what lies between them
  const like = made.map((m, r) => { const w = ((way[r] % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2); return made.findIndex((q, i) => q.every((v, k) => Math.abs(v - m[k]) < 1e-3) && Math.abs(Math.sin(2 * (way[i] - w))) < 0.05); });
  // (a small piece has one owner and one stone, whichever street most of it lies on)
  const piece = new Uint16Array(n * n), stoneOf: number[] = [-1], ofSquare = new Map<number, number>();
  for (let o = 0, heap: number[] = []; o < n * n && stoneOf.length < 65000; o++) if (!piece[o] && yard(o)) {
    heap.length = 0; heap.push(o); piece[o] = stoneOf.length;
    for (let i = 0; i < heap.length; i++) for (const q of [heap[i] - 1, heap[i] + 1, heap[i] - n, heap[i] + n]) if (q >= 0 && q < n * n && !piece[q] && yard(q)) { piece[q] = stoneOf.length; heap.push(q); }
    // (what lies open along a square goes on in the square's stone, up to the walls round it)
    const by = new Map<number, number>();
    let rim = 0;
    for (const c of heap) for (const q of [c - 1, c + 1, c - n, c + n]) if (q >= 0 && q < n * n && !yard(q)) { rim++; const v = own[q]; if (v > 0 && v < 65535) by.set(v - 1, (by.get(v - 1) ?? 0) + 1); }
    const [sq_, touch] = [...by].filter(([k]) => squares[k]?.tint && squares[k].stone !== TAR && squares[k].area > 150).sort((a, b) => b[1] - a[1])[0] ?? [-1, 0], to = squares[sq_];
    if (to?.tint && touch > 0.12 * rim && (touch > 5 * cells || touch > 0.22 * rim) && heap.length < 2500 * cells * cells) {
      let r = ofSquare.get(sq_);
      if (r === undefined) { ofSquare.set(sq_, (r = made.length)); made.push([to.stone, ...to.tint] as Laid); way.push(to.way ?? 0); like.push(r); }
      stoneOf.push(r);
      continue;
    }
    const votes = new Map<number, number>();
    if (heap.length < 900 * cells * cells) for (let i = 0; i < heap.length; i += Math.max(1, heap.length >> 5)) {
      const x = ((heap[i] % n) + 0.5) / cells - half, z = (Math.floor(heap[i] / n) + 0.5) / cells - half, q = runOf(nearest(x, z)[0], x, z);
      if (q >= 0) votes.set(like[q], (votes.get(like[q]) ?? 0) + 1);
    }
    stoneOf.push([...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1);
  }
  // (a corner of a metre laid for a thin strip can lie a metre and more from it, and is of its stone all the same)
  const round = Array.from({ length: 49 }, (_, q) => [(q % 7) - 3, Math.floor(q / 7) - 3]).sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).map(([i, j]) => j * n + i);
  const owner = (x: number, z: number): number => { const o = cell(x, z); if (o < 3 * n + 3 || o > n * (n - 3) - 4) return -1; for (const q of round) if (piece[o + q]) return stoneOf[piece[o + q]]; return -1; };
  const runs = new Map<number, number>(), runAt = (x: number, z: number): number => {
    const key = Math.round(x * 2 + 4096) * 16384 + Math.round(z * 2 + 4096);
    let r = runs.get(key);
    if (r === undefined) { r = owner(x, z); if (r < 0) { r = runOf(nearest(x, z)[0], x, z); if (r >= 0) r = like[r]; } runs.set(key, r); }
    return r;
  };
  /** How far it is to the nearest street of those laid like this one. */
  const away = (r: number, x: number, z: number): number => (r === like[open] ? FAR : Math.sqrt(stand.nearest(x, z, FAR, (o) => { const s = spots[o]; return like[s[3]] === r ? (s[0] - x) ** 2 + (s[1] - z) ** 2 : Infinity; }).d));
  const known = new Map<number, number>(), put = (x: number, z: number, r: number): number => {
    const key = (r * 131072 + Math.round(x * 50) + 65536) * 131072 + Math.round(z * 50) + 65536;
    let v = known.get(key);
    if (v !== undefined) return v;
    const [o, d] = nearest(x, z), high = o < 0 ? 0 : spots[o][2], out = Math.min(1, Math.max(0, (FAR - d) / 8)), h = (high && high + Math.min(0.05, Math.max(0, d - 0.15) * 0.012)) * out * out * (3 - 2 * out) * level(x, z), co = Math.cos(way[r]), si = Math.sin(way[r]), lay_ = made[r];
    known.set(key, (v = base + at.length / 9));
    at.push(x, z, 0.006 + Math.max(0, h - 0.01), x * co + z * si, -x * si + z * co, ...lay_);
    return v;
  };
  let laid = 0;
  const C = 1, lim = half - 8, tri = (r: number, a: number[], b: number[], c: number[]): void => { const t = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(t) < 1e-3) return; laid += Math.abs(t) / 2; const u = put(a[0], a[1], r), v = put(b[0], b[1], r), w = put(c[0], c[1], r); if (t < 0) index.push(u, v, w); else index.push(u, w, v); };
  /** How far beyond the outer edge of the nearest pavement a spot lies, and along which kerb; null at its ends and past its corners. */
  const beyond = (x: number, z: number): [past: number, run: number] | null => {
    const [o] = nearest(x, z), e = o < 0 ? -1 : spots[o][4];
    if (e < 0) return null;
    const [first, many] = k.runs[spots[o][3]], dx = x - k.p[e], dz = z - k.p[e + 1], along = dz * k.p[e + 2] - dx * k.p[e + 3];
    let best: [number, number] | null = null;
    for (const f of [e + POINT, e - POINT]) {
      if (f < first * POINT || f >= (first + many) * POINT) continue;
      const step = (k.p[f + 1] - k.p[e + 1]) * k.p[e + 2] - (k.p[f] - k.p[e]) * k.p[e + 3], t = Math.abs(step) < 0.05 ? -1 : along / step;
      if (t > -0.3 && t < 1.3 && k.p[e + 2] * k.p[f + 2] + k.p[e + 3] * k.p[f + 3] > 0.98) best = [dx * k.p[e + 2] + dz * k.p[e + 3] - (k.p[e + 4] + (k.p[f + 4] - k.p[e + 4]) * t), spots[o][3]];
    }
    return best;
  };
  const lay = (x: number, z: number, c: number): void => {
    const pt = [[x, z], [x, z + c], [x + c, z + c], [x + c, z]], whose = [...new Set(pt.map(([a, b]) => runAt(a, b)))];
    if (whose.some((r) => r < 0)) return;
    let g = clipped(pt, pt.map(([a, b]) => Math.min(smooth(all, a, b) - 0.5, smooth(edge, a, b) + 0.04)));
    // (under a pavement only its edge: two sheets a hair apart come up through each other in waves)
    const past = g.map(([a, b]) => beyond(a, b));
    if (past.every((e) => e && e[1] === past[0]![1]) && past.some((e) => e![0] < -0.04)) g = clipped(g, past.map((e) => e![0] + 0.04));
    for (const r of whose) {
      // (one street's stone meets the next one's along a line, not along the squares of the grid)
      let part = g;
      for (const q of whose) if (q !== r && part.length > 2) part = clipped(part, part.map(([a, b]) => away(q, a, b) - away(r, a, b)));
      for (let v = 1; v + 1 < part.length; v++) tri(r, part[0], part[v], part[v + 1]);
    }
  };
  // blocks of two metres where all of it is open, else metre by metre; a block with small neighbours has their corners along its sides too, or on
  // a hill the ground would show through the cracks between
  /** Whether the ground is even enough there for one block of two metres: on a hump it would come up through the middle. */
  const even = (x: number, z: number): boolean => { const g = [0, 1, 2].map((j) => [0, 1, 2].map((i) => ground(x + i * C, z + j * C))), m = g[1][1]; return [[g[0][1], g[0][0], g[0][2]], [g[2][1], g[2][0], g[2][2]], [g[1][0], g[0][0], g[2][0]], [g[1][2], g[0][2], g[2][2]], [m, g[0][0], g[2][2]], [m, g[0][2], g[2][0]]].every(([q, a, b]) => q - (a + b) / 2 < 0.008); };
  // (half a metre under what lies beside it, for a gap between the two is seen and the seam is not)
  const by = new Uint8Array(n * n);
  for (let o = n + 1; o < n * (n - 1) - 1; o++) if (yard(o)) for (const q of [0, 1, -1, n, -n, n + 1, n - 1, 1 - n, -1 - n]) by[o + q] = 1;
  const B = Math.floor((2 * lim) / (2 * C)), kind = new Uint8Array(B * B), some = new Uint8Array(B * B);
  for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
    let has = 0, whole = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const o = cell(a * 2 * C - lim + 0.25 + i / 2, b * 2 * C - lim + 0.25 + j / 2); if (by[o]) { has++; some[b * B + a] |= 1 << ((j >> 1) * 2 + (i >> 1)); } if (all[o] > 0.99 && edge[o] > 0.3 && !walk[o]) whole++; }
    const X = a * 2 * C - lim, Z = b * 2 * C - lim, who = has === 16 && whole === 16 ? runAt(X, Z) : -1;
    kind[b * B + a] = !has ? 0 : who >= 0 && runAt(X + 2 * C, Z) === who && runAt(X, Z + 2 * C) === who && runAt(X + 2 * C, Z + 2 * C) === who && even(a * 2 * C - lim, b * 2 * C - lim) ? 2 : 1;
  }
  // (from the middle outwards: in a town that is paved all over not all of it can be laid)
  const order: number[] = [], far = (o: number): number => Math.max(Math.abs((o % B) - B / 2), Math.abs(Math.floor(o / B) - B / 2));
  for (let b = 1; b < B - 1; b++) for (let a = 1; a < B - 1; a++) if (kind[b * B + a]) order.push(b * B + a);
  order.sort((a, b) => far(a) - far(b) || a - b);
  for (const o of order) {
    if (laid >= 90000) break;
    const a = o % B, b = (o - a) / B, x = a * 2 * C - lim, z = b * 2 * C - lim;
    if (kind[o] === 1) for (let q = 0; q < 4; q++) { if (some[o] & (1 << q)) lay(x + (q & 1) * C, z + (q >> 1) * C, C); }
    if (kind[o] !== 2) continue;
    const sides = [o - 1, o + B, o + 1, o - B].map((e) => kind[e] === 1);
    if (!sides.includes(true)) { lay(x, z, 2 * C); continue; }
    const r = runAt(x, z);
    if (r < 0) continue;
    const ring = [[x, z], [x, z + C], [x, z + 2 * C], [x + C, z + 2 * C], [x + 2 * C, z + 2 * C], [x + 2 * C, z + C], [x + 2 * C, z], [x + C, z]].filter((_, q) => !(q & 1) || sides[q >> 1]);
    ring.forEach((e, q) => tri(r, [x + C, z + C], e, ring[(q + 1) % ring.length]));
  }
  return laid ? { at: Float32Array.from(at), index: Uint32Array.from(index) } : null;
}

/** Lawns lie flush with the pavement before them, not a step below it: the ground behind it is brought up to its edge and runs out again within a few metres. */
export function flush(k: Kerbs, of: Uint8Array, n: number, land: Land): void {
  const { h, n: m, half, cell } = land, up = new Float32Array(m * m), under = new Uint8Array(m * m), FLAT = 3.6, OUT = 9;
  for (const [first, many] of k.runs) for (let i = first; i + 1 < first + many; i++) {
    const o = i * POINT, q = o + POINT, L = Math.hypot(k.p[q] - k.p[o], k.p[q + 1] - k.p[o + 1]), steps = Math.max(1, Math.ceil(L / (cell * 0.7)));
    if (L > 40) continue;
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps, at = (e: number): number => k.p[o + e] * (1 - t) + k.p[q + e] * t, x = at(0), z = at(1), u = at(2), v = at(3), wide = at(4), lift = k.p[o + 7] > 0.5 || k.p[q + 7] > 0.5 ? 0 : at(10), low = Math.min(lift, at(5)), grass = wide < 0.25 && k.p[o + 7] < 0.5 && k.p[q + 7] < 0.5 && low > 0.06;
      for (let d = 0; d < wide + (lift > 0.02 ? OUT : 0); d += cell * 0.7) {
        const a = Math.floor((x + u * d + half) / cell), b = Math.floor((z + v * d + half) / cell);
        if (a < 0 || b < 0 || a >= m || b >= m) break;
        const c = b * m + a, off = ((a + 0.5) * cell - half - x) * u + ((b + 0.5) * cell - half - z) * v - wide;
        // (a kerb with grass behind it is a hand wide, and its gutter a foot: the ground may begin to climb under them, as far as they cover it. Climbing behind it only, the lawn stood a hand's breadth below the stone)
        if (grass && off < 0.95) {
          if (off < -0.52) { if (lift > 0.05) under[c] = 1; continue; }
          up[c] = Math.max(up[c], off < 0 ? Math.min(lift, 0.03 / (0.48 - off)) : lift + 0.04 * (1 - off));
          continue;
        }
        if (off < -0.2) { if (at(10) > 0.05 && k.p[o + 7] < 0.5) under[c] = 1; continue; }
        const e = off < FLAT ? 1 : Math.max(0, 1 - (off - FLAT) / (OUT - FLAT));
        // (where the kerb is let down it begins as low as that)
        up[c] = Math.max(up[c], (low + (lift - low) * Math.min(1, Math.max(0, off / 1.3))) * Math.min(1, (off + 0.2) / 0.5) * e * e * (3 - 2 * e));
      }
    }
  }
  const f = n / m;
  for (let c = 0; c < m * m; c++) if (up[c] > 0 && !under[c]) {
    const i = c % m, j = (c - i) / m, w = of[Math.floor((j + 0.5) * f) * n + Math.floor((i + 0.5) * f)];
    if (w === 255 || w === PAVING) h[c] += up[c];
  }
}

/** The ground between a town's pavements and its houses is even, as somebody laid it: on a slope it climbs in one plane and not in waves. `kept`: what stays as it is, the walls that hold a hill. */
export function evened(k: Kerbs, of: Uint8Array, n: number, solid: Uint8Array, land: Land, kept: readonly (readonly [number, number])[]): void {
  const { h, n: m, half, cell } = land, f = n / m, DEEP = 16, mine = new Uint8Array(m * m), at = (x: number, z: number): number => { const a = Math.floor((x + half) / cell), b = Math.floor((z + half) / cell); return a < 2 || b < 2 || a >= m - 2 || b >= m - 2 ? -1 : b * m + a; };
  const seen = (c: number): number => Math.floor((Math.floor(c / m) + 0.5) * f) * n + Math.floor(((c % m) + 0.5) * f);
  for (let o = 0; o < k.p.length; o += POINT) for (let d = k.p[o + 4] + 0.7; d < k.p[o + 4] + DEEP; d += cell * 0.7) {
    const c = at(k.p[o] + k.p[o + 2] * d, k.p[o + 1] + k.p[o + 3] * d);
    if (c < 0 || solid[seen(c)] || (of[seen(c)] !== 255 && of[seen(c)] !== PAVING)) break;
    mine[c] = 1;
  }
  for (let o = 0; o < k.p.length; o += POINT) for (let d = 0; d < k.p[o + 4] + 0.6; d += cell * 0.5) { const c = at(k.p[o] + k.p[o + 2] * d, k.p[o + 1] + k.p[o + 3] * d); if (c >= 0) mine[c] = 0; }
  for (const [x, z] of kept) for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const c = at(x + a, z + b); if (c >= 0) mine[c] = 0; }
  const cells: number[] = [];
  for (let c = 0; c < m * m; c++) if (mine[c]) cells.push(c);
  for (let turn = 0; turn < 60; turn++) for (let i = 0; i < cells.length; i++) { const c = cells[turn & 1 ? cells.length - 1 - i : i]; h[c] = (h[c - 1] + h[c + 1] + h[c - m] + h[c + m]) / 4; }
}

/** Slabs that no kerb reaches, and the drives (`rings`) that climb a bank of lawn: laid over every bump of the survey they stood in lumps. They and two metres round them lie even now. */
export function eased(k: Kerbs, of: Uint8Array, n: number, solid: Uint8Array, land: Land, rings: ArrayLike<number>[]): void {
  const { h, n: m, half, cell } = land, f = n / m, mine = new Uint8Array(m * m), cells: number[] = [], was = Float32Array.from(h), at = (x: number, z: number): number => { const a = Math.floor((x + half) / cell), b = Math.floor((z + half) / cell); return a < 2 || b < 2 || a >= m - 2 || b >= m - 2 ? -1 : b * m + a; };
  for (const r of rings) fill([r], half, m, (j, a, b) => { for (let v = Math.max(2, j - 2); v <= Math.min(m - 3, j + 2); v++) for (let u = Math.max(2, a - 2); u <= Math.min(m - 3, b + 2); u++) mine[v * m + u] = 1; });
  for (let c = 0; c < m * m; c++) { const q = Math.floor((Math.floor(c / m) + 0.5) * f) * n + Math.floor(((c % m) + 0.5) * f); if (solid[q]) mine[c] = 0; else if (of[q] === PAVING) mine[c] = 1; }
  // (the street, its kerb and its pavement stay as they are)
  for (let o = 0; o < k.p.length; o += POINT) for (let d = -6; d < k.p[o + 4] + 0.6; d += cell * 0.5) { const c = at(k.p[o] + k.p[o + 2] * d, k.p[o + 1] + k.p[o + 3] * d); if (c >= 0) mine[c] = 0; }
  for (let c = 2 * m; c < m * m - 2 * m; c++) if (mine[c] && c % m > 1 && c % m < m - 2) cells.push(c);
  for (let turn = 0; turn < 24; turn++) for (let i = 0; i < cells.length; i++) { const c = cells[turn & 1 ? cells.length - 1 - i : i]; h[c] = (h[c - 1] + h[c + 1] + h[c - m] + h[c + m]) / 4; }
  for (const c of cells) h[c] = Math.min(was[c] + 0.45, Math.max(was[c] - 0.45, h[c])); // (what is higher than that is a step, and stays one)
}
