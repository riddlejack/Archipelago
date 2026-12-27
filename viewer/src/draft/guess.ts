// WHAT A HOUSE IS LIKE THAT NOBODY TOOK A PHOTO OF. A region's kit knows how its towns are built on the whole, and not which house is the old one. The map knows more than it says: a street of
// small outlines wall to wall with shops in them is an old one, wide ones apart are blocks, and rows of the same size again and again were put up by one builder in our time. How much follows from
// that was counted, not thought up: some thousand houses in passers-by's photos, in towns drawn by lot all over the world, were looked at one by one, and what the map says of each was set
// beside it (viewer/tools/guess/). In towns that were left out it tells an old house, a block and a house of our time apart in two cases of three; the kit alone in fewer than half.
import { type Tree, KITS, TALL, TREES } from './guess-table';
import type { Shape } from './plot';

/** What is counted of each house, in this order; viewer/tools/guess/count.py counts the same, and its check compares the two. After these come the shares of its region's two kits, and where it lies. */
export const COUNTED = ['area', 'round', 'square', 'long', 'wide', 'gap', 'n60', 'cover60', 'n150', 'cover150', 'med150', 'spread150', 'same150', 'high150', 'grid150', 'touch150', 'shed150', 'pois40', 'pois150', 'pois400', 'inside', 'centre_d', 'centre_n', 'n400', 'cover400'] as const;
const N = COUNTED.length, GAP = 25;

interface One { s: Shape; p: Float64Array; x: number; z: number; area: number; high: number; x0: number; z0: number; x1: number; z1: number }

class Squares<T> {
  private readonly m = new Map<number, T[]>();
  constructor(private readonly s: number) {}
  add(x: number, z: number, t: T): void { const k = Math.floor(x / this.s) * 65536 + Math.floor(z / this.s), l = this.m.get(k); if (l) l.push(t); else this.m.set(k, [t]); }
  each(x: number, z: number, r: number, f: (t: T) => void): void {
    const { s } = this, i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    for (let i = Math.floor((x - r) / s); i <= i1; i++) for (let j = Math.floor((z - r) / s); j <= j1; j++) for (const t of this.m.get(i * 65536 + j) ?? []) f(t);
  }
}

/** The middle of an outline and the ground it covers. */
function middle(p: Float64Array): [number, number, number] {
  let a = 0, x = 0, z = 0; const n = p.length, ox = p[0], oz = p[1];
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j] - ox, az = p[j + 1] - oz, bx = p[i] - ox, bz = p[i + 1] - oz, c = ax * bz - bx * az; a += c; x += (ax + bx) * c; z += (az + bz) * c; }
  return Math.abs(a) < 1e-6 ? [ox, oz, 0] : [ox + x / (3 * a), oz + z / (3 * a), Math.abs(a) / 2];
}

/** The smallest box round an outline, however it lies: its long side, its short side, and which way the long one runs. */
function boxed(p: Float64Array): [number, number, number] {
  let best = Infinity, o: [number, number, number] = [0, 0, 0]; const n = p.length;
  // (one side of the smallest box lies on a side of the hull, and the hull's sides are among the lines from corner to corner: for a round thing of many corners its own sides will do)
  const try_ = (dx: number, dz: number): void => {
    const d = Math.hypot(dx, dz); if (d < 0.05) return; dx /= d; dz /= d;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < n; i += 2) { const u = p[i] * dx + p[i + 1] * dz, v = p[i + 1] * dx - p[i] * dz; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const a = u1 - u0, b = v1 - v0; if (a * b < best - 1e-9) { best = a * b; o = a >= b ? [a, b, Math.atan2(dz, dx)] : [b, a, Math.atan2(dx, -dz)]; }
  };
  for (let i = 0; i < n; i += 2) if (n > 60) try_(p[(i + 2) % n] - p[i], p[(i + 3) % n] - p[i + 1]); else for (let j = i + 2; j < n; j += 2) try_(p[j] - p[i], p[j + 1] - p[i + 1]);
  return o;
}

const toEdge = (x: number, z: number, p: Float64Array): number => {
  let d = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const ax = p[j], az = p[j + 1], ux = p[i] - ax, uz = p[i + 1] - az, l = ux * ux + uz * uz, t = l ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)) : 0; d = Math.min(d, (x - ax - t * ux) ** 2 + (z - az - t * uz) ** 2); }
  return Math.sqrt(d);
};
const within = (x: number, z: number, p: Float64Array): boolean => { let is = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) is = !is; return is; };
/** How far two outlines stand from each other: 0 where one lies in the other or over it. */
function apart(a: One, b: One): number {
  if (within(a.p[0], a.p[1], b.p) || within(b.p[0], b.p[1], a.p)) return 0;
  let d = Infinity;
  for (let i = 0; i < a.p.length; i += 2) d = Math.min(d, toEdge(a.p[i], a.p[i + 1], b.p));
  for (let i = 0; i < b.p.length; i += 2) d = Math.min(d, toEdge(b.p[i], b.p[i + 1], a.p));
  return d;
}
const median = (v: number[]): number => { v.sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

/** The numbers of COUNTED for every house within `reach` of the spot, by its place in `buildings`. `places`: where the map knows a business or anything else with a name, `told` metres out. */
export function count(buildings: Shape[], places: [number, number][], reach: number, told = Infinity): Map<number, Float64Array> {
  const all: One[] = [], of = new Map<One, number>(), near = new Squares<One>(50), out = new Map<number, Float64Array>();
  buildings.forEach((s, i) => {
    if (s.kind !== 3 || s.props.is_underground === true || !s.p[0]) return;
    let p = s.p[0]; const n = p.length;
    if (n > 6 && p[0] === p[n - 2] && p[1] === p[n - 1]) p = p.subarray(0, n - 2);
    const [x, z, area] = middle(p);
    if (area < 12 || Math.max(Math.abs(x), Math.abs(z)) > reach + 420) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
    const o = { s, p, x, z, area, high: Number(s.props.height) || (Number(s.props.num_floors) ? Number(s.props.num_floors) * 3.2 + 0.6 : 0), x0, z0, x1, z1 };
    all.push(o); of.set(o, i); near.add(x, z, o);
  });
  if (!all.length) return out;
  // a town's middle is where the most of its places are, looked for 600 m round; over a whole draft each square of 400 m has its own
  const spots = new Squares<[number, number]>(50), thick = new Map<[number, number], number>(), middles = new Map<string, [number, number, number]>();
  for (const q of places) spots.add(q[0], q[1], q);
  const denser = (q: [number, number]): number => { let w = thick.get(q); if (w === undefined) { w = 0; spots.each(q[0], q[1], 480, (o) => { w! += Math.exp(-((q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2) / 28800); }); thick.set(q, w); } return w; };
  const midst = (x: number, z: number): [number, number, number] => {
    const i = Math.round(x / 400) * 400, j = Math.round(z / 400) * 400, key = `${i} ${j}`; let m = middles.get(key);
    if (!m) {
      const l = places.filter((q) => Math.max(Math.abs(q[0] - i), Math.abs(q[1] - j)) < 600); m = [i, j, l.length];
      if (l.length > 4) { m[2] = 0; for (const q of l) { const w = denser(q); if (w > m[2]) m = [q[0], q[1], w]; } }
      middles.set(key, m);
    }
    return m;
  };
  // (what nobody fetched isn't missing: near the edge of what is known the shops are counted by the ground that is)
  const known = (x: number, z: number, r: number): number => Math.max(0.25, (Math.max(0, Math.min(told, x + r) - Math.max(-told, x - r)) * Math.max(0, Math.min(told, z + r) - Math.max(-told, z - r))) / (4 * r * r));
  // wall to wall with another, and how far off the nearest is that does not lean on it
  const leans = new Map<One, number>(), gap = new Map<One, number>(), boxes = new Map<One, [number, number, number]>();
  const reached = new Squares<One>(60);
  for (const o of all) for (let i = Math.floor((o.x0 - GAP) / 60); i <= Math.floor((o.x1 + GAP) / 60); i++) for (let j = Math.floor((o.z0 - GAP) / 60); j <= Math.floor((o.z1 + GAP) / 60); j++) reached.add(i * 60 + 1, j * 60 + 1, o);
  for (const o of all) {
    if (Math.max(Math.abs(o.x), Math.abs(o.z)) > reach + 160) continue;
    let g = GAP, n = 0; const met = new Set<One>([o]);
    const see = (q: One): void => {
      if (met.has(q)) return; met.add(q);
      if (Math.max(q.x0 - o.x1, o.x0 - q.x1, q.z0 - o.z1, o.z0 - q.z1) > g) return;
      const d = apart(o, q);
      if (d < 0.6) n++; else if (d < g) g = d;
    };
    for (let i = Math.floor(o.x0 / 60); i <= Math.floor(o.x1 / 60); i++) for (let j = Math.floor(o.z0 / 60); j <= Math.floor(o.z1 / 60); j++) reached.each(i * 60 + 1, j * 60 + 1, 0, see);
    leans.set(o, n); gap.set(o, g); boxes.set(o, boxed(o.p));
  }
  for (const o of all) {
    if (Math.max(Math.abs(o.x), Math.abs(o.z)) > reach) continue;
    const f = new Float64Array(N), [long, short] = boxes.get(o)!;
    let around = 0; for (let i = 0, n = o.p.length; i < n; i += 2) around += Math.hypot(o.p[(i + 2) % n] - o.p[i], o.p[(i + 3) % n] - o.p[i + 1]);
    let n60 = 0, a60 = 0, a150 = 0, n400 = 0, a400 = 0, sheds = 0, rows = 0, re = 0, im = 0, weight = 0; const logs: number[] = [], highs: number[] = [];
    near.each(o.x, o.z, 400, (q) => {
      const d = Math.hypot(q.x - o.x, q.z - o.z); if (d >= 400) return;
      if (d > 0) { n400++; a400 += q.area; }
      if (d >= 150) return;
      if (d > 0) { a150 += q.area; if (d < 60) { n60++; a60 += q.area; } }
      logs.push(Math.log(q.area)); if (q.high) highs.push(q.high); if (q.area < 40) sheds++; if (leans.get(q)) rows++;
      const w = Math.sqrt(q.area), t = 4 * (boxes.get(q)?.[2] ?? 0); re += w * Math.cos(t); im += w * Math.sin(t); weight += w;
    });
    const [cx, cz, most] = midst(o.x, o.z), n = logs.length, mean = logs.reduce((a, b) => a + b, 0) / n;
    let p40 = 0, p150 = 0, p400 = 0, inside = 0;
    spots.each(o.x, o.z, 400, (q) => { const d = Math.hypot(q[0] - o.x, q[1] - o.z); if (d < 400) p400++; if (d < 150) p150++; if (d < 40) p40++; });
    spots.each((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, Math.max(o.x1 - o.x0, o.z1 - o.z0) / 2 + 1, (q) => { if (within(q[0], q[1], o.p) || toEdge(q[0], q[1], o.p) < 1) inside++; });
    f.set([Math.log(o.area), (4 * Math.PI * o.area) / around ** 2, o.area / Math.max(long * short, 1), long, short, gap.get(o)!, n60, a60 / 11310, n - 1, a150 / 70686, 0, Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / n), logs.filter((v) => Math.abs(v - mean) < 0.25).length / n,
      highs.length ? median(highs) : -1, Math.hypot(re, im) / weight, rows / n, sheds / n, p40, p150 / known(o.x, o.z, 150), p400 / known(o.x, o.z, 400), inside, Math.hypot(o.x - cx, o.z - cz), most, n400, a400 / 502655]);
    f[10] = median(logs);
    out.set(of.get(o)!, f);
  }
  return out;
}

/** What a forest's trees come to together. */
const added = (trees: Tree[], f: ArrayLike<number>): number => trees.reduce((sum, [at, limit, low, high, leaf]) => { let i = 0; for (;;) { const next = f[at[i]] <= limit[i] ? low[i] : high[i]; if (next < 0) return sum + leaf[-next - 1]; i = next; } }, 0);
/** What each of a forest's answers comes to, made into odds. */
function asked(trees: Tree[][], f: ArrayLike<number>): number[] {
  const v = trees.map((of) => added(of, f)), top = Math.max(...v), e = v.map((q) => Math.exp(q - top)), all = e.reduce((a, b) => a + b, 0);
  return e.map((q) => q / all);
}

/** What is supposed of a house, in hundredths: the odds that it is an old one, a block or a house of our time (looks.ts's sorts), then for each of these in turn those of its wall being plaster, brick, wood, stone or metal,
 *  then for each in turn those of its roof being flat or pitched; and last its height to the top of its roof, in decimetres. */
export const SORTS = 3, STUFFS = 5, HIGH = SORTS + SORTS * STUFFS + SORTS * 2, SUPPOSED = HIGH + 1;
/** Of the shares of what a kit builds: how many there are, and how many of them, the first, are of its walls. */
const MIX = 11, WALLS = 6;
/** That for every house within `reach`, by its id. `told`: how far out the places are known. `kits`: which kits the region's cities and its suburbs are built from. */
export function guesses(buildings: Shape[], places: [number, number][], reach: number, told: number, [lat, lon]: [number, number], kits: readonly [string, string]): [string, number[]][] {
  const share = kits.flatMap((id) => (KITS[id] ?? KITS['']).map((v) => v / 100)), out: [string, number[]][] = [];
  // (what walls are made of is the region's own affair, and the forest has seen few of some regions: in towns that were left out the two together knew the walls better than either)
  const wont = (n: number, from: number, by: number): number[] => Array.from({ length: n }, (_, q) => (Math.sqrt((share[from + q] + 0.03) * (share[MIX + from + q] + 0.03))) ** by), walls = wont(STUFFS, 0, 0.5), roofs = wont(2, WALLS, 0.25);
  for (const [i, f] of count(buildings, places, reach, told)) {
    const all = [...f, ...share, lon, lat], each = (trees: Tree[][], by: number[]): number[] => [0, 1, 2].flatMap((t) => { const p = asked(trees, [...all, t === 0 ? 1 : 0, t === 1 ? 1 : 0, t === 2 ? 1 : 0]).map((v, q) => v * by[q]), n = p.reduce((a, b) => a + b, 0); return p.map((v) => v / n); });
    out.push([String(buildings[i].props.id ?? buildings[i].id), [...asked(TREES.sort, all), ...each(TREES.wall, walls), ...each(TREES.roof, roofs), Math.exp(added(TALL, all)) / 10].map((v) => Math.round(100 * v))]);
  }
  return out;
}
