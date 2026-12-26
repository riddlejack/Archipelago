// Where the road, its paint, the pavements and the squares lie, worked out aside (aside.ts) for paving.ts, which dresses them: every
// point is set on the ground under it, which takes a second or two in a city. Files in, and lists to be drawn out, with how high the
// pavement stands over the ground (`up`), how high the road lies (`Bed`), and the near ground let down under both.

export interface CarriageDoc { points: number; at: string; index: string; /** seed, kind (0 tar, 1 concrete), how worn 0 to 1, whether in a town, how wide, its rank, whether on a bridge */ streets: number[][] }

/** x, z, height, along, across, from the strip's middle, half the strip, from the kerb, use, street, to where one stops */
const ROAD_POINT = 11, GROUND = -9000;
/** what is drawn is cut into squares of so many metres, so that what is behind one's back is not */
const TILE = 128;
export const USE = { cars: 0, turn: 1, bus: 2, cycle: 3, park: 4, angled: 5, square: 6, half: 7, edge: 8, tram: 9, junction: 10, verge: 11 } as const;
/** the most a road rises toward its middle, for the rain to run off */
export const CROWN = 0.036;
const crown = (d: number): number => Math.min(CROWN, d * 0.03 - 0.034);

const STRIP = 12;
/** x, z, the way in, how broad, how high, metres along, a wall at its end, which way the slabs lie, how far off their first joint is, how high it is behind the kerb */
/** what a kerb may be painted (the last is a wall faced with bricks): photocopy/paving.py KERB_PAINT */
const PAINTED = [null, [0.36, 0.030, 0.026], [0.58, 0.36, 0.035], [0.035, 0.12, 0.33], [0.045, 0.21, 0.085], [0.56, 0.55, 0.52], [0.185, 0.092, 0.068]] as const, BRICK = 6;
/** the kerb stone's width, and the channel water runs in before it */
export const STONE = 0.15, CHANNEL = 0.32, EDGING = 0.06;
/** a kerb and its gutter cast in one, two feet over all, before a strip of grass; and what a kerb's points say of what ends them there (photocopy/suburb.py) */
const BROAD = 0.45, LAWN = 3;
/** a kerb with no more pavement than this has none; how far the turf behind it takes to come down to the lawn, its colour, and its number among what is laid (paving.ts) */
const BARE = 0.21, VERGE = 0.28, TURF = [0.121, 0.167, 0.079], SOD = 10;

/** how deep the slope behind a kerb let down is */
const RAMP = 1.4;
/** How high a pavement stands so far in from the road: a little more toward the wall, for the rain, and up from a kerb let down. */
const rise = (high: number, full: number, off: number, end: number): number => high + (full - high) * Math.min(1, Math.max(0, off - STONE) / Math.max(0.3, Math.min(RAMP, end) - STONE)) + Math.min(0.05, Math.max(0, off - STONE) * 0.012);
/** How high a row of stones, told as offsets and heights, lies so far in from its kerb. */
const across = (row: number[], off: number): number => {
  let i = 2;
  while (i < row.length - 2 && row[i] < off) i += 2;
  const from = row[i - 2], long = row[i] - from;
  return long > 1e-6 ? row[i - 1] + (row[i + 1] - row[i - 1]) * Math.min(1, Math.max(0, (off - from) / long)) : row[i + 1];
};

interface Ground { height(x: number, z: number): number }
const LEVEL: Ground = { height: () => 0 };
/** heights of a square of ground, `n` a side, as terrain.ts draws them */
export interface Sheet { cx: number; cz: number; half: number; cell: number; n: number; h: Float32Array }

/** The same as RingMesh.height and Terrain.height (terrain.ts), to the bit. */
export class Lie implements Ground {
  constructor(private readonly all: Sheet[]) {}
  height(x: number, z: number): number {
    for (const r of this.all) if (Math.abs(x - r.cx) < r.half - r.cell && Math.abs(z - r.cz) < r.half - r.cell) return this.on(r, x, z);
    return this.on(this.all[this.all.length - 1], x, z);
  }
  private on({ cx, cz, half, cell, n, h }: Sheet, x: number, z: number): number {
    const u = Math.min(n - 1.001, Math.max(0, (x - cx + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z - cz + half) / cell - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  }
}

/** One thing to draw: its lists by name, how many numbers a point has in each, and its triangles. */
export interface Piece { lists: Record<string, Float32Array>; index: Uint16Array | Uint32Array; /** the squares it is made of, where it is of several */ parts?: Part[] }
/** a stretch of its triangles, and the box they are in: from x, y, z to x, y, z */
export interface Part { start: number; count: number; box: number[] }

/** bytes of points in one list, at most: a list goes to the card whole, in one frame of somebody on the move */
const FULL = 6 << 20;
/** Squares that lie together in one list, some megabytes each. By the Thames 114 of the 350 things in a picture were squares of paving, and three.js prepares each from the
 *  beginning, 17 microseconds of a quick computer; now they are a dozen, and each square is still left out where it is out of view or hidden (houses-seen.ts). */
export function gathered(all: Piece[]): Piece[] {
  if (all.length < 3) return all;
  const boxes = all.map(({ lists: { position: p } }) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const c = i % 3; if (p[i] < b[c]) b[c] = p[i]; if (p[i] > b[c + 3]) b[c + 3] = p[i]; } return b; });
  // neighbours in the list are neighbours on the ground: the bits of where they are, by turns
  const spread = (v: number): number => { let r = 0; for (let k = 0; k < 13; k++) r += ((v >> k) & 1) * 4 ** k; return r; }, place = boxes.map((b) => spread(Math.floor((b[0] + b[3]) / 2 / TILE) + 4096) + 2 * spread(Math.floor((b[2] + b[5]) / 2 / TILE) + 4096));
  const order = all.map((_, i) => i).sort((i, j) => place[i] - place[j]), weight = (p: Piece): number => Object.values(p.lists).reduce((n, a) => n + a.byteLength, 0), out: Piece[] = [];
  for (let from = 0; from < order.length;) {
    let to = from, bytes = 0;
    do bytes += weight(all[order[to++]]); while (to < order.length && bytes + weight(all[order[to]]) < FULL);
    const of = order.slice(from, to).map((i) => ({ p: all[i], box: boxes[i] })), lists: Piece['lists'] = {}, index = new Uint32Array(of.reduce((n, { p }) => n + p.index.length, 0)), parts: Part[] = [];
    for (const name of Object.keys(of[0].p.lists)) {
      const a = (lists[name] = new Float32Array(of.reduce((n, { p }) => n + p.lists[name].length, 0)));
      let k = 0;
      for (const { p } of of) { a.set(p.lists[name], k); k += p.lists[name].length; }
    }
    let points = 0, start = 0;
    for (const { p, box } of of) {
      for (let k = 0; k < p.index.length; k++) index[start + k] = p.index[k] + points;
      parts.push({ start, count: p.index.length, box });
      start += p.index.length; points += p.lists.position.length / 3;
    }
    out.push({ lists, index, parts });
    from = to;
  }
  return out;
}
const narrow = (index: number[]): Uint16Array | Uint32Array => { for (let i = index.length - 1; i >= 0; i--) if (index[i] >= 65535) return new Uint32Array(index); return new Uint16Array(index); };

const STONES: [string, number][] = [['position', 3], ['normal', 3], ['at', 4], ['kerbA', 4], ['kerbB', 4], ['tint', 4], ['grid', 3]];

/** Triangles gathered by where they are, so that what is behind one's back is not drawn. */
class Tiles {
  private readonly m = new Map<string, { v: Record<string, number[]>; index: number[]; n: number }>();
  constructor(private readonly names: [string, number][]) {}
  at(x: number, z: number): { v: Record<string, number[]>; index: number[]; n: number } {
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = this.m.get(k);
    if (!t) this.m.set(k, (t = { v: Object.fromEntries(this.names.map(([n]) => [n, []])), index: [], n: 0 }));
    return t;
  }
  pieces(): Piece[] { return [...this.m.values()].map((t) => ({ lists: Object.fromEntries(this.names.map(([n]) => [n, new Float32Array(t.v[n])])), index: narrow(t.index) })); }
}

export function layRoad(P: Float32Array, index: Uint32Array, d: CarriageDoc, ground: Ground): { pieces: Piece[]; bed: Bed } {
  // (on a hill the ground came up through a drive's broad triangles in long grey patches. A bridge has its own heights)
  [P, index] = bend(P, index, ROAD_POINT, ground, BENT, (a, b) => P[a * ROAD_POINT + 2] < GROUND && P[b * ROAD_POINT + 2] < GROUND);
  const n = P.length / ROAD_POINT, tiles = new Map<string, number[]>();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), at = new Float32Array(n * 4), of = new Float32Array(n * 4), who = new Float32Array(n * 4);
  const slope = (x: number, z: number, ax: number, az: number): number => (ground.height(x + ax, z + az) - ground.height(x - ax, z - az)) / 2;
  // a paver rides over the lumps of a few hands' breadth that the ground has; by the kerb the two must meet
  const lie = (x: number, z: number, much: number): number => { const h = ground.height(x, z); return much ? h + ((ground.height(x + 0.8, z) + ground.height(x - 0.8, z) + ground.height(x, z + 0.8) + ground.height(x, z - 0.8)) / 4 - h) * 0.75 * much : h; };
  for (let i = 0; i < n; i++) {
    const o = i * ROAD_POINT, [x, z, y, s, t, v, hw, edge, use, street, stop] = P.subarray(o, o + ROAD_POINT), own = y > GROUND, r = d.streets[street], wild = !own && !r[3],
      // by a kerb the tar dips into the channel. With none it lies on the ground as a slab, and chips lie heaped against it, or the ground's own lumps would come up through both
      up = use === USE.verge ? (edge > 0 ? 0.03 : 0) : wild ? Math.min(CROWN, edge * 0.03) + 0.045 : crown(own ? edge + 0.3 : edge);
    pos[i * 3] = x; pos[i * 3 + 1] = (own ? y : lie(x, z, Math.min(1, Math.max(0, edge - 0.3) / 1.5))) + up; pos[i * 3 + 2] = z;
    let nx = 0, nz = 0;
    if (!own) { nx = -slope(x, z, 1, 0); nz = -slope(x, z, 0, 1); }
    const l = Math.hypot(nx, 1, nz);
    nor[i * 3] = nx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = nz / l;
    at[i * 4] = s; at[i * 4 + 1] = t; at[i * 4 + 2] = v; at[i * 4 + 3] = hw;
    of[i * 4] = edge; of[i * 4 + 1] = use; of[i * 4 + 2] = Math.min(stop, 99); of[i * 4 + 3] = r[4];
    who[i * 4] = r[0]; who[i * 4 + 1] = r[1]; who[i * 4 + 2] = r[2]; who[i * 4 + 3] = r[3] + r[6] * 2; // 1 in a town, 2 more on a bridge
  }
  // chips lie by the road, and no curtain of them hangs down the wall that carries it
  const hangs = (a: number, b: number, c: number): boolean => {
    if (![a, b, c].some((i) => P[i * ROAD_POINT + 8] === USE.verge && P[i * ROAD_POINT + 7] < 0)) return false;
    const [ux, uy, uz, vx, vy, vz] = [b, c].flatMap((i) => [0, 1, 2].map((e) => pos[i * 3 + e] - pos[a * 3 + e]));
    return Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) > 0.45 * Math.abs(uz * vx - ux * vz);
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * ROAD_POINT, k = `${Math.floor(P[a] / TILE)},${Math.floor(P[a + 1] / TILE)}`;
    if (hangs(index[i], index[i + 1], index[i + 2])) continue;
    let t = tiles.get(k);
    if (!t) tiles.set(k, (t = []));
    t.push(index[i], index[i + 1], index[i + 2]);
  }
  const pieces = [...tiles.values()].map((t): Piece => {
    // each square has its own points, so that the card is sent no more than is seen
    const map = new Map<number, number>(), idx = t.map((i) => { let k = map.get(i); if (k === undefined) map.set(i, (k = map.size)); return k; }), lists: Piece['lists'] = {};
    for (const [name, from, size] of [['position', pos, 3], ['normal', nor, 3], ['at', at, 4], ['kind', of, 4], ['who', who, 4]] as const) {
      const a = (lists[name] = new Float32Array(map.size * size));
      for (const [i, k] of map) for (let c = 0; c < size; c++) a[k * size + c] = from[i * size + c];
    }
    return { lists, index: narrow(idx) };
  });
  return { pieces, bed: Bed.of(pos, index, (i) => P[i * ROAD_POINT + 2] < GROUND && P[i * ROAD_POINT + 8] !== USE.verge) }; // a bridge has decks.ts
}

/** A `Bed` as it is handed over: where its points are, its triangles, and which of them lie in each square of two metres. `keys` is a table
 *  looked into at the key's own place and after it; `from`: where that square's triangles begin in `items`, and where they end. */
export interface BedLists { pos: Float32Array; index: Uint16Array | Uint32Array; keys: Uint32Array; from: Uint32Array; items: Uint32Array }
const cell = (u: number, v: number): number => (u + 32768) * 65536 + v + 32768, NONE = 0xffffffff;
const place = (key: number, mask: number): number => (Math.imul(key ^ (key >>> 15), 0x9e3779b1) >>> 8) & mask;

/** Triangles filed under where they are: how high a road or a pavement truly is, for whatever stands or is painted on it. */
export class Bed {
  constructor(readonly lists: BedLists) {}

  static of(pos: Float32Array, index: Uint16Array | Uint32Array, keep: (first: number) => boolean = () => true): Bed {
    const cells = new Map<number, number[]>();
    let all = 0;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (!keep(a)) continue;
      const x0 = pos[a * 3], x1 = pos[b * 3], x2 = pos[c * 3], z0 = pos[a * 3 + 2], z1 = pos[b * 3 + 2], z2 = pos[c * 3 + 2];
      const right = Math.floor(Math.max(x0, x1, x2) / 2), low = Math.floor(Math.max(z0, z1, z2) / 2);
      for (let u = Math.floor(Math.min(x0, x1, x2) / 2); u <= right; u++) for (let v = Math.floor(Math.min(z0, z1, z2) / 2); v <= low; v++) {
        const k = cell(u, v), l = cells.get(k);
        if (l) l.push(i); else cells.set(k, [i]);
        all++;
      }
    }
    const size = 2 ** Math.ceil(Math.log2(cells.size * 2 + 2)), keys = new Uint32Array(size).fill(NONE), from = new Uint32Array(size * 2), items = new Uint32Array(all);
    let n = 0;
    for (const [k, l] of cells) {
      let p = place(k, size - 1);
      while (keys[p] !== NONE) p = (p + 1) & (size - 1);
      keys[p] = k; from[p * 2] = n; from[p * 2 + 1] = n + l.length;
      for (const i of l) items[n++] = i;
    }
    return new Bed({ pos, index, keys, from, items });
  }

  /** How high it lies here, or null beside it. Where two streets' tar laps over, the upper one counts: it is what one sees, and what paint lies on. */
  height(x: number, z: number): number | null {
    const { pos: p, index, keys, from, items } = this.lists, k = cell(Math.floor(x / 2), Math.floor(z / 2)), mask = keys.length - 1;
    let at = place(k, mask), top: number | null = null;
    while (keys[at] !== k) { if (keys[at] === NONE) return null; at = (at + 1) & mask; }
    for (let m = from[at * 2], end = from[at * 2 + 1]; m < end; m++) {
      const i = items[m];
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, bx = p[b] - p[a], bz = p[b + 2] - p[a + 2], cx = p[c] - p[a], cz = p[c + 2] - p[a + 2], qx = x - p[a], qz = z - p[a + 2];
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-7) continue;
      const u = (qx * cz - cx * qz) / det, v = (bx * qz - qx * bz) / det;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) { const h = p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * v; if (top === null || h > top) top = h; }
    }
    return top;
  }
}

/** Paint: ruler edges, for it is sprayed through a mask or laid hot between two shoes, and worn from within, first off the stones that
 *  stand highest and where the tyres run. */
export function layPaint(P: Float32Array, stand: (x: number, z: number) => number): Piece[] {
  const tiles = new Map<string, { pos: number[]; nor: number[]; at: number[]; of: number[]; idx: number[]; n: number }>();
  for (let i = 0; i < P.length; i += STRIP) {
    const [x0, z0, x1, z1, w0, w1, colour, r0, r1, y0, y1, from] = P.subarray(i, i + STRIP), L = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / L, dz = (z1 - z0) / L, own = y0 > GROUND, k = `${Math.floor(x0 / TILE)},${Math.floor(z0 / TILE)}`;
    let t = tiles.get(k);
    if (!t) tiles.set(k, (t = { pos: [], nor: [], at: [], of: [], idx: [], n: 0 }));
    // each bar of a crossing has its own years: one in four is worn to half
    const u = from === 0 && !(P[i + STRIP + 11] > 0) && Math.max(w0, w1) > 0.25 ? Math.abs(Math.sin(x0 * 12.99 + z0 * 78.23) * 43758.55) % 1 : -1, more = u < 0 ? 0 : u < 0.25 ? 0.3 - u * 0.4 : (u - 0.7) * 0.2;
    // broad bars bend with the road under them, or it would come through
    const broad = Math.max(w0, w1) > 0.2, long = Math.max(1, Math.ceil(L / (broad ? 0.5 : 1))), across = Math.max(1, Math.ceil(Math.max(w0, w1) / (broad ? 0.45 : 1.6)));
    for (let a = 0; a <= long; a++) for (let c = 0; c <= across; c++) {
      const f = a / long, wide = w0 + (w1 - w0) * f, v = -wide / 2 + (wide * c) / across, x = x0 + dx * L * f - dz * v, z = z0 + dz * L * f + dx * v;
      t.pos.push(x, own ? y0 + (y1 - y0) * f + CROWN : stand(x, z), z);
      t.nor.push(-dz, 0, dx); // which way is across, for lines too fine to be seen from afar
      t.at.push(from + L * f, v, wide, colour);
      t.of.push(Math.max(0, r0 + (r1 - r0) * f + more), L);
      if (a < long && c < across) { const q = t.n + a * (across + 1) + c; t.idx.push(q, q + 1, q + across + 1, q + 1, q + across + 2, q + across + 1); }
    }
    t.n += (long + 1) * (across + 1);
  }
  return [...tiles.values()].map((t) => ({ lists: { position: new Float32Array(t.pos), normal: new Float32Array(t.nor), at: new Float32Array(t.at), kind: new Float32Array(t.of) }, index: narrow(t.idx) }));
}

/** Colours of the mats, linear, in the order of photocopy/paving.py: none, yellow, buff, white, grey, red. */
const MATS = [[0, 0, 0], [0.56, 0.38, 0.055], [0.40, 0.31, 0.19], [0.46, 0.45, 0.42], [0.17, 0.17, 0.17], [0.24, 0.065, 0.045]];

/** Studs, or bars to follow, let into the pavement for those who find their way with their feet. */
function layMats(mats: number[][], stand: (x: number, z: number) => number): Piece {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], tint: number[] = [], index: number[] = [];
  mats.forEach(([x, z, nx, nz, long, deep, off, colour, bars], i) => {
    const n = pos.length / 3, L = bars ? 1 : 5, D = 2;
    for (let a = 0; a <= L; a++) for (let b = 0; b <= D; b++) {
      const u = (a / L - 0.5) * long, v = off + (deep * b) / D, px = x + nx * v - nz * u, pz = z + nz * v + nx * u;
      pos.push(px, stand(px, pz) + 0.004, pz); nor.push(nx, 0, nz); at.push(u + long / 2, v - off, long, deep); tint.push(...MATS[colour], bars * 2 + ((i * 0.618) % 1));
      if (a < L && b < D) { const q = n + a * (D + 1) + b; index.push(q, q + D + 1, q + 1, q + 1, q + D + 1, q + D + 2); }
    }
  });
  return { lists: { position: new Float32Array(pos), normal: new Float32Array(nor), at: new Float32Array(at), tint: new Float32Array(tint) }, index: narrow(index) };
}

/** The triangles of a sheet, halved where the ground bends under one: an edge is cut by what lies at its own two ends and its middle, so the triangles on both sides agree. */
export function bend(P: Float32Array, index: Uint32Array, C: number, ground: Ground, off = 0.012, lies: (a: number, b: number) => boolean = () => true): [Float32Array, Uint32Array] {
  const more: number[] = [], age: number[] = [], out: number[] = [], cut = new Map<number, number>(), n = P.length / C, at = (i: number, k: number): number => (i < n ? P[i * C + k] : more[(i - n) * C + k]);
  const high = new Map<number, number>(), h = (i: number): number => { let y = high.get(i); if (y === undefined) high.set(i, (y = ground.height(at(i, 0), at(i, 1)))); return y; };
  const old = (i: number): number => (i < n ? 0 : age[i - n]); // how many halvings made it: three are enough, and slivers would go on for ever
  const middle = (a: number, b: number): number => {
    if (a > b) [a, b] = [b, a];
    const key = a * 2 ** 26 + b, had = cut.get(key);
    if (had !== undefined) return had;
    let m = -1;
    const now = Math.max(old(a), old(b)), x = (at(a, 0) + at(b, 0)) / 2, z = (at(a, 1) + at(b, 1)) / 2;
    if (now < 3 && (a >= n || b >= n || lies(a, b)) && Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1)) > 0.6 && Math.abs(ground.height(x, z) - (h(a) + h(b)) / 2) > off) {
      m = n + more.length / C;
      age.push(now + 1);
      for (let k = 0; k < C; k++) more.push((at(a, k) + at(b, k)) / 2);
    }
    cut.set(key, m);
    return m;
  };
  const split = (a: number, b: number, c: number): void => {
    const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a), some = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
    if (!some) out.push(a, b, c);
    else if (some === 3) { split(a, ab, ca); split(ab, b, bc); split(ca, bc, c); split(ab, bc, ca); }
    else if (ab < 0) { if (bc < 0) { split(a, b, ca); split(ca, b, c); } else if (ca < 0) { split(a, b, bc); split(a, bc, c); } else { split(ca, bc, c); split(a, b, bc); split(a, bc, ca); } }
    else if (bc >= 0) { split(ab, b, bc); split(a, ab, bc); split(a, bc, c); }
    else if (ca >= 0) { split(a, ab, ca); split(ab, b, c); split(ab, c, ca); }
    else { split(a, ab, c); split(ab, b, c); }
  };
  for (let i = 0; i < index.length; i += 3) {
    split(index[i], index[i + 1], index[i + 2]);
  }
  if (!more.length) return [P, index];
  const all = new Float32Array(P.length + more.length);
  all.set(P); all.set(more, P.length);
  return [all, new Uint32Array(out)];
}

/** how far a road's triangle may be off the ground in its middle, in metres, before it is halved */
const BENT = 0.03;

/** steeper than this nobody lays slabs: a sheet of them that hangs over a bank looks melted */
const STEEP = 0.7;

/** A pavement ends where a bank begins, one that falls away behind it or one that climbs: its breadths (the fifth number of a point) cut to where the ground still lies about as the kerb does. */
export function banked(P: Float32Array, C: number, first: number, count: number, ground: Ground): void {
  const wide: number[] = [], sheer = (x: number, z: number): boolean => Math.hypot(ground.height(x + 0.4, z) - ground.height(x - 0.4, z), ground.height(x, z + 0.4) - ground.height(x, z - 0.4)) > 1.2 * STEEP * 0.8;
  let cut = false;
  for (let i = first; i < first + count; i++) {
    const o = i * C, x = P[o], z = P[o + 1], nx = P[o + 2], nz = P[o + 3], w = P[o + 4], y = ground.height(x + nx * 0.25, z + nz * 0.25);
    let last = y, s = 0.75;
    for (; s < w; s += 0.5) { const g = ground.height(x + nx * s, z + nz * s); if (Math.abs(g - last) > STEEP / 2 || Math.abs(g - y) > 0.2 + 0.3 * s) break; last = g; }
    // (nor does its edge lie on such a bank that falls away along it: in the inner corner of a bend three rows ended within a step of one another, at the top, halfway and at the foot)
    let to = s < w ? Math.max(0.6, s - 0.6) : w;
    while (to > 0.6 && sheer(x + nx * to, z + nz * to)) to = Math.max(0.6, to - 0.4);
    wide.push(to);
    cut ||= to < w;
  }
  if (!cut) return;
  const least = wide.map((_, i) => Math.min(...wide.slice(Math.max(0, i - 2), i + 3)));
  for (let i = 0; i < count; i++) {
    const o = (first + i) * C, near = least.slice(Math.max(0, i - 2), i + 3), w = Math.min(wide[i], near.reduce((a, v) => a + v, 0) / near.length);
    if (w < P[o + 4] - 0.05) { P[o + 4] = w; if (P[o + 7] !== LAWN) P[o + 7] = 0; }
  }
}

/** And a lane that is paved from wall to wall ends at the brink where on one side there is no wall: from its middle out to where the ground falls off or climbs. A strip whose middle lies on the bank already is measured from the side of it that does not. */
export function brinks(P: Float32Array, C: number, first: number, count: number, ground: Ground): void {
  const sides: [number[], number[]] = [[], []], high = (o: number, s: number): number => ground.height(P[o] + P[o + 2] * s, P[o + 1] + P[o + 3] * s);
  let cut = false, from = 0.5, least = Infinity;
  for (const f of [0.5, 0.3, 0.7, 0.12, 0.88]) {
    let bad = 0;
    for (let i = first; i < first + count; i++) { const o = i * C, s = P[o + 4] * f; if (Math.abs(high(o, s + 0.25) - high(o, s - 0.25)) > STEEP * 0.5) bad++; }
    if (bad < least) { least = bad; from = f; }
    if (!bad) break;
  }
  for (let i = first; i < first + count; i++) {
    const o = i * C, w = P[o + 4], mid = w * from;
    for (const e of [0, 1]) {
      const way = e ? 1 : -1, room = e ? w - mid : mid, at = (s: number): number => high(o, mid + way * s);
      let last = at(0), s = 0.4;
      for (; s < room; s += 0.4) { const g = at(s); if (Math.abs(g - last) > STEEP * 0.4) break; last = g; }
      if (s >= room && Math.abs(at(room) - last) > STEEP * 0.4) s = room - 0.01;
      sides[e].push(s < room ? Math.min(room, Math.max(0.4, s - 0.5)) : room);
      cut ||= s < room;
    }
  }
  if (!cut) return;
  const [left, right] = sides.map((side) => { // (its edge runs true, and does not follow every square of the ground)
    const low = side.map((_, i) => Math.min(...side.slice(Math.max(0, i - 2), i + 3)));
    return side.map((v, i) => { const near = low.slice(Math.max(0, i - 2), i + 3); return Math.min(v, near.reduce((a, q) => a + q, 0) / near.length); });
  });
  for (let i = 0; i < count; i++) {
    const o = (first + i) * C, mid = P[o + 4] * from, a = mid - left[i], b = P[o + 4] - mid - right[i];
    if (a > 0.05) { P[o] += P[o + 2] * a; P[o + 1] += P[o + 3] * a; P[o + 4] -= a; }
    if (b > 0.05) { P[o + 4] -= b; P[o + 7] = 0; }
  }
}

export class Laid {
  readonly up: Uint8Array;
  readonly stones: Piece[] = [];
  readonly squares: Piece[] = [];
  mats: Piece | null = null;
  /** along the kerbs with grass behind them: x, z and the way in */
  private readonly brim: number[] = [];
  constructor(private readonly ground: Ground, private readonly ring: { cx: number; cz: number; half: number }, private readonly n: number, private readonly road: Bed | null) { this.up = new Uint8Array(n * n); }

  /** How far the pavement stands over the ground here. */
  lift(x: number, z: number): number { return lifted(this.up, this.n, this.ring, x, z); }

  lay(P: Float32Array, runs: number[][], mats: number[][]): void {
    const tiles = new Tiles(STONES);
    const up = this.up, { cx, cz, half } = this.ring, cells = this.n / (half * 2);
    const mark = (x: number, z: number, h: number): void => {
      const i = Math.floor((x - cx + half) * cells), j = Math.floor((z - cz + half) * cells);
      if (i >= 0 && j >= 0 && i < this.n && j < this.n) up[j * this.n + i] = Math.max(up[j * this.n + i], Math.min(255, Math.max(1, Math.round(h * 500))));
    };
    const POINT = P.length / runs.reduce((n, r) => Math.max(n, r[0] + r[1]), 0); // the last, its paint, is not in older worlds
    for (const [first, count, surface, r, g, b, kr, kg, kb, lr, lg, lb, band, seed, bare = 0, aloft = 0] of runs) {
      const ground: Ground = aloft ? LEVEL : this.ground; // (the stones on a bridge: how high they lie is told from the world's zero, for the ground there is the river's bed)
      // a lane paved from wall to wall, or across a square, has neither kerb nor channel
      let flat = true;
      for (let i = first; i < first + count && flat; i++) flat = P[i * POINT + 10] < 0.05 || P[i * POINT + 8] === 8; // (8: a line of flat stones set into such a lane)
      if (!flat) banked(P, POINT, first, count, ground); else if (P[first * POINT + 4] > 1.2) brinks(P, POINT, first, count, ground);
      const own = flat ? -1 : seed + 2 * bare; // no kerb at all, or one the tar runs right up to
      // a street is a hand's breadth higher in its middle, and comes down to what it opens into: a pavement alone falls to one side
      const from = P[first * POINT + 6], till = P[(first + count - 1) * POINT + 6];
      const bow = (s: number, off: number, wide: number): number => Math.min(0.05, 0.012 * Math.max(0, Math.min(off, wide - off))) * Math.min(1, Math.max(0, Math.min(s - from, till - s)) / 3);
      // (as many courses in every row of a street, and a ramp's line in all of them once there is one: rows cut differently part between their points wherever the ground bends, and grass stood in the slit)
      let widest = 0, let_ = 0;
      for (let o = first * POINT; o < (first + count) * POINT; o += POINT) { widest = Math.max(widest, P[o + 4]); if (P[o + 10] - P[o + 5] > 0.01) let_ = 1; }
      const more = Math.max(1, Math.ceil(widest / (flat ? 0.9 : 1.8))) + let_;
      const walk = flat && surface === 0 && widest <= 2.3; // (a walk through lawns is one slab broad, and has joints across it only, however it winds: laid by the compass, one ran slantwise down the whole of it)
      for (let i = first; i < first + count - 1; i++) {
        const o = i * POINT, q = o + POINT;
        if (flat && Math.abs(ground.height(P[o] + P[o + 2] * P[o + 4] / 2, P[o + 1] + P[o + 3] * P[o + 4] / 2) - ground.height(P[q] + P[q + 2] * P[q + 4] / 2, P[q + 1] + P[q + 3] * P[q + 4] / 2)) > 1.2 * Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]) + 0.1) continue; // (nor does one hang down a cliff)
        const t = tiles.at(P[o], P[o + 1]), base = t.n;
        const grass = !flat && P[o + 7] === LAWN && P[q + 7] === LAWN, edged = !flat && (P[o + 7] < 0.5 || P[q + 7] < 0.5), turfed = edged && Math.max(P[o + 4], P[q + 4]) <= BARE && P[o + 7] < 0.5 && P[q + 7] < 0.5, row = 8 + more + (edged ? 5 : 1) + (turfed ? 2 : 0);
        // the slabs lie one way from this row to the next
        const cw = Math.cos(P[o + 8]), sw = Math.sin(P[o + 8]), v0 = P[o + 9] + STONE;
        // where the slabs turn to follow the kerb the mason cuts them along one line, and every joint ends there
        const turns = (k: number): boolean => k > first && k < first + count - 1 && (Math.abs(P[k * POINT + 8] - P[(k - 1) * POINT + 8]) > 0.004 || Math.abs(P[k * POINT + 9] - P[(k - 1) * POINT + 9]) > 0.02);
        const cutHere = turns(i), cutNext = !cutHere && turns(i + 1), long = Math.max(0.05, Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]));
        const paint = POINT > 11 ? PAINTED[P[o + 11]] : null, [cr, cg, cb] = paint ?? [kr, kg, kb];
        // what is walked on, as it is drawn: how far from the kerb and how high, in the first row and in the second
        const tread: number[][] = [[], []];
        // (where a yard or a square goes on, it has points of its own along the line they meet in, and hair cracks would show the ground: so the last course runs in under it)
        for (const e of [o, q]) {
          const x = P[e], z = P[e + 1], nx = P[e + 2], nz = P[e + 3], wide = P[e + 4], high = P[e + 5], s = P[e + 6], wall = P[e + 7], full = P[e + 10];
          const end = Math.max(wide, STONE + 0.1), open = wall > 0.5 ? end : Math.max(STONE + 0.05, end - (flat ? 0.015 : EDGING)); // (stones that lie level with the tar beside them go down into it only at their very edge)
          // the ground's own lie here, which the pavement keeps
          const slope = (ax: number, az: number): number => (ground.height(x + nx * 0.3 + ax, z + nz * 0.3 + az) - ground.height(x + nx * 0.3 - ax, z + nz * 0.3 - az)) / 1.6;
          const ux = -slope(0.8, 0), uz = -slope(0, 0.8), l = Math.hypot(ux, 1, uz);
          // the road is laid evener than the ground, and the kerb goes with it
          const bed = (off: number): number | null => this.road?.height(x - nx * off, z - nz * off) ?? null, road = flat ? null : bed(0.06) ?? bed(0.15) ?? bed(0.3) ?? bed(0.6), by = road === null ? 0 : road + 0.03 - ground.height(x, z);
          const put = (off: number, h: number, part: number, face = 0, back = false, turf = false): void => {
            const px = x + nx * off, pz = z + nz * off, tar = part === 0 && road !== null ? this.road!.height(px - nx * 0.01, pz - nz * 0.01) ?? road - 0.01 : null, meets = flat && !aloft && (e === first * POINT || e === (first + count - 1) * POINT) ? this.road?.height(px, pz) ?? null : null; // (its last course lies flush with the tar it ends at)
            const y = meets !== null ? meets + (off > end - 0.01 ? -0.02 : 0.006) : tar !== null ? tar + (off ? 0.013 : 0.026) : (wall === LAWN ? ground.height(x, z) + by : ground.height(px, pz) + by * Math.max(0, 1 - Math.max(0, off) / 1.6)) + h;
            t.v.position.push(px, y, pz);
            if (part > 1 && !face) tread[e === o ? 0 : 1].push(off, y);
            if (face) t.v.normal.push(-nx * face, 0, -nz * face); else t.v.normal.push(ux / l, 1 / l, uz / l);
            t.v.at.push(s, off, part, turf ? SOD : surface);
            // (paint is for drivers to see: the stone along the back of a pavement has none)
            if (back) t.v.kerbA.push(kr, kg, kb, 0); else t.v.kerbA.push(cr, cg, cb, !paint ? band : P[o + 11] === BRICK ? -2 : -1);
            if (paint && !back) t.v.kerbB.push(kr, kg, kb, own); else t.v.kerbB.push(lr, lg, lb, own);
            if (turf) { const k = 0.86 + 0.28 * (Math.abs(Math.sin(px * 12.9 + pz * 78.2) * 43758.5) % 1); t.v.tint.push(TURF[0] * k, TURF[1] * k, TURF[2] * k, off > end + 0.1 ? 9.9 : 9); } // (how far across it lies stands behind the comma: its outer edge is frayed by it)
            else t.v.tint.push(r, g, b, wall > 0.5 && wall < 1.5 ? end - off : 9); // 2: no wall, but a yard as high
            if (walk) t.v.grid.push((off / wide) * 1.5 + 0.01, s, 9); else if (P[o + 8] > 7) t.v.grid.push(off, s + (off - wide / 2) * P[o + 9], 9 + wide); /* (more than 9: a street, and how broad) */ else t.v.grid.push(px * cw + pz * sw, pz * cw - px * sw - v0, e === o ? (cutHere ? 0 : cutNext ? long : 9) : cutHere ? long : cutNext ? 0 : 9);
            t.n++;
          };
          const top = (off: number): number => (flat ? high + bow(s, off, end) : rise(high, full, off, end));
          const over = road === null ? 0.028 : 0; // stones run on under the channel
          put(wall === LAWN ? -BROAD : -CHANNEL, 0.006 + over, 0);
          // (the tar falls towards the kerb only from a narrow channel's lip on: a broad gutter lies over that bend)
          const dip = wall === LAWN && road !== null ? Math.max(0, Math.max(bed(0.32) ?? -1e9, bed(0.2) ?? -1e9) - 0.014 - (bed(0.01) ?? road)) : 0;
          put(0, 0.022 + over, 0);
          if (dip > 0) { const y = t.v.position; y[y.length - 2] += dip; }
          put(0, -0.05, 1, 1); put(0.015, high, 1, 1);
          put(0.015, high, 2); put(STONE, high, 2);
          const foot = let_ ? Math.min(RAMP, open) : flat ? 0 : STONE; // (without a kerb the stones begin at the very edge: nothing else covers it where another street of stones runs by)
          for (let m = 0; m <= more; m++) { const off = let_ && m === 0 ? STONE : foot + ((open - foot) * (m - let_)) / Math.max(1, more - let_); put(off, top(off) - (m ? 0 : 0.004), 3); }
          if (grass) { put(STONE, high, 1, -1); put(STONE, high - 0.16, 1, -1); }
          else { put(open, top(open), 3); put(wall > 1.5 ? end + 0.05 : wall > 0.5 || flat ? end : open, wall > 1.5 ? top(end) - 0.006 : wall > 0.5 ? top(end) : flat ? top(end) - 0.02 : top(open), 3); }
          // where no wall and no yard ends it, a narrow stone holds the slabs together, and the ground lies as much lower as it does
          if (edged) { const bare_ = wall < 0.5, at = bare_ ? open : end, h = top(at); put(at, h, 2, 0, true); put(end, h, 2, 0, true); put(end, h, 1, -1, true); put(end, bare_ ? -0.3 : h, 1, -1, true); }
          // (a kerb with a lawn right behind it: the ground has a height a metre and falls off before the stone, whose back stood there like a wall. So the turf goes up to it)
          if (turfed) { put(end - 0.01, top(end) - 0.008, 3, 0, false, true); put(end + VERGE, -0.015 - by * Math.max(0, 1 - (end + VERGE) / 1.6), 3, 0, false, true); }
        }
        // strips between the two rows; the last is nothing where a wall ends it
        for (const k of [...(flat ? [] : bare ? [2, 4] : [0, 2, 4]), ...(grass ? [] : Array.from({ length: more }, (_, m) => 6 + m)), 7 + more, ...(edged ? [9 + more, 11 + more] : []), ...(turfed ? [13 + more] : [])]) t.index.push(base + k, base + k + row, base + k + 1, base + k + 1, base + k + row, base + k + row + 1);
        const W = P[o + 4], len = Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]);
        if (grass) { // what stands behind it stands on ground that is as high already; under the gutter the ground must not climb with it
          for (let f = 0; f < 1; f += 0.12 / Math.max(len, 0.12)) this.brim.push(P[o] + (P[q] - P[o]) * f, P[o + 1] + (P[q + 1] - P[o + 1]) * f, P[o + 2], P[o + 3]);
          continue;
        }
        if (aloft) continue; // (a deck tells by itself how high one stands on it)
        for (let f = 0; f < 1; f += 0.2 / Math.max(len, 0.2)) for (let w = 0.05; w < W; w += 0.2) {
          const x = P[o] + (P[q] - P[o]) * f + P[o + 2] * w, z = P[o + 1] + (P[q + 1] - P[o + 1]) * f + P[o + 3] * w, a = across(tread[0], w), b = across(tread[1], w);
          mark(x, z, a + (b - a) * f - ground.height(x, z)); // whoever stands here stands on the stones, which are laid evener than the ground
        }
      }
    }
    const laid = tiles.pieces();
    this.stones.push(...laid);
    if (!mats.length) return;
    const near = new Set<string>(), key = (x: number, z: number): string => `${Math.round(x / 4)},${Math.round(z / 4)}`;
    for (const [x, z] of mats) for (const a of [-2, 0, 2]) for (const b of [-2, 0, 2]) near.add(key(x + a, z + b));
    const beds = laid.map((m) => { const q = m.lists.position, part = m.lists.at; return Bed.of(q, m.index, (i) => part[i * 4 + 2] > 1.5 && near.has(key(q[i * 3], q[i * 3 + 2]))); });
    this.mats = layMats(mats, (x, z) => { for (const b of beds) { const h = b.height(x, z); if (h !== null) return h; } return this.ground.height(x, z) + this.lift(x, z); });
  }

  /** Squares and terraces, from edge to edge. A point: x, z, how high, along the courses, across them, what it is laid with, its colour. */
  open(P: Float32Array, index: Uint32Array): void {
    const ground = this.ground;
    const C = POINTS.square;
    [P, index] = bend(P, index, C, ground);
    const tiles = new Tiles(STONES), had = new Map<string, number>(), { cx, cz, half } = this.ring, cells = this.n / (half * 2), up = this.up;
    for (let i = 0; i < index.length; i += 3) {
      { // (over the edge of a quay or down a bank the ground goes on without it)
        const [o, p, q] = [0, 1, 2].map((k) => index[i + k] * C), y = ground.height(P[o], P[o + 1]), ux = P[p] - P[o], uz = P[p + 1] - P[o + 1], vx = P[q] - P[o], vz = P[q + 1] - P[o + 1], uy = ground.height(P[p], P[p + 1]) - y, vy = ground.height(P[q], P[q + 1]) - y;
        if (Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) > STEEP * Math.abs(uz * vx - ux * vz)) continue;
      }
      const t = tiles.at(P[index[i] * C], P[index[i] * C + 1]), [a, b, c] = [0, 1, 2].map((k) => {
        const o = index[i + k] * C, x = P[o], z = P[o + 1], key = `${index[i + k]} ${Math.floor(P[index[i] * C] / TILE)},${Math.floor(P[index[i] * C + 1] / TILE)}`;
        let n = had.get(key);
        if (n !== undefined) return n;
        const ux = (ground.height(x - 1, z) - ground.height(x + 1, z)) / 2, uz = (ground.height(x, z - 1) - ground.height(x, z + 1)) / 2, l = Math.hypot(ux, 1, uz);
        t.v.position.push(x, ground.height(x, z) + P[o + 2], z); t.v.normal.push(ux / l, 1 / l, uz / l);
        t.v.at.push(P[o + 3], 2, 3, P[o + 5]); t.v.kerbA.push(0, 0, 0, 0); t.v.kerbB.push(0, 0, 0, 0); t.v.tint.push(P[o + 6], P[o + 7], P[o + 8], 9); t.v.grid.push(P[o + 3], P[o + 4], 9);
        had.set(key, (n = t.n++));
        return n;
      });
      t.index.push(a, b, c);
      const [p, q, r] = [0, 1, 2].map((k) => index[i + k] * C), n = Math.ceil(Math.max(Math.hypot(P[q] - P[p], P[q + 1] - P[p + 1]), Math.hypot(P[r] - P[p], P[r + 1] - P[p + 1])) * cells * 1.5) + 1;
      for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
        const at = (k: number): number => P[p + k] + ((P[q + k] - P[p + k]) * u + (P[r + k] - P[p + k]) * v) / n, col = Math.floor((at(0) - cx + half) * cells), row = Math.floor((at(1) - cz + half) * cells);
        if (col >= 0 && row >= 0 && col < this.n && row < this.n) up[row * this.n + col] = Math.max(up[row * this.n + col], Math.round(at(2) * 500));
      }
    }
    this.squares.push(...tiles.pieces());
  }

  /** Is the ground covered here, and all round, by a road or by paving? */
  under(x: number, z: number, round: number): boolean {
    for (const [a, b] of [[0, 0], [round, 0], [-round, 0], [0, round], [0, -round]]) if (this.lift(x + a, z + b) <= 0 && (this.road?.height(x + a, z + b) ?? null) === null) return false;
    return true;
  }

  /** The heights of a sheet let down where something else lies over it. */
  sunk({ cx, cz, half, cell, n, h: was }: Sheet, deep: number): Float32Array {
    const h = new Float32Array(was), round = Math.min(0.8, Math.max(0.3, cell * 1.2)); // (a fine one as far as the gutter, or the step up behind a kerb shows in it)
    const tar = new Float32Array(n * n).fill(Infinity); // how high the road lies over the middle of each cell
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx - half + (i + 0.5) * cell, z = cz - half + (j + 0.5) * cell;
      tar[j * n + i] = this.road?.height(x, z) ?? Infinity;
      if (this.under(x, z, round)) h[j * n + i] -= deep;
    }
    // a road is evener than the ground across it. Where that climbs away from its edge, the last cells are cut down to it, or a tooth of the slope stands out of the tar in each of them
    if (this.road) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const at = j * n + i;
      if (h[at] < was[at]) continue;
      const beside = Math.min(tar[at], tar[at - 1], tar[at + 1], tar[at - n], tar[at + n]), top = beside < Infinity ? beside : Math.min(tar[at - n - 1], tar[at - n + 1], tar[at + n - 1], tar[at + n + 1]);
      if (top < h[at] && h[at] - top < CUT) h[at] = top - (tar[at] < Infinity ? 0.02 : 0);
    }
    // and between their middles, at the edge of a drive, the ground stood a finger's breadth over the tar in long grey patches: whatever is so near is let down till it does not
    const fine = Math.max(1, Math.round(cell / FINE)), press = (x: number, z: number, y: number): void => {
      const c = (x - cx + half) / cell - 0.5, d = (z - cz + half) / cell - 0.5, i = Math.floor(c), j = Math.floor(d);
      if (i < 1 || j < 1 || i > n - 3 || j > n - 3) return;
      const at = j * n + i, a = c - i, b = d - j, p = (1 - a) * (1 - b), q = a * (1 - b), r = (1 - a) * b, s = a * b, over = h[at] * p + h[at + 1] * q + h[at + n] * r + h[at + n + 1] * s - y + 0.006;
      if (over <= 0 || over > NEAR) return;
      const by = over / (p * p + q * q + r * r + s * s);
      h[at] -= by * p; h[at + 1] -= by * q; h[at + n] -= by * r; h[at + n + 1] -= by * s;
    };
    if (this.road) for (let j = 1; j < n - 2; j++) for (let i = 1; i < n - 2; i++) {
      const at = j * n + i;
      if (tar[at] === Infinity && tar[at + 1] === Infinity && tar[at + n] === Infinity && tar[at + n + 1] === Infinity) continue;
      for (let v = 0; v < fine; v++) for (let u = 0; u < fine; u++) {
        const x = cx - half + (i + 0.5 + u / fine) * cell, z = cz - half + (j + 0.5 + v / fine) * cell, y = this.road.height(x, z);
        if (y !== null) press(x, z, y);
      }
    }
    // so too with slabs, on whose last course the ground beside them lay
    for (const m of [...this.stones, ...this.squares]) {
      const v = m.lists.position, part = m.lists.at, I = m.index;
      for (let k = 0; k < I.length; k += 3) {
        const a = I[k], b = I[k + 1], c = I[k + 2];
        if (part[a * 4 + 2] < 1.5 || part[b * 4 + 2] < 1.5 || part[c * 4 + 2] < 1.5) continue; // (a kerb's face, the channel)
        const ax = v[a * 3], az = v[a * 3 + 2], ux = v[b * 3] - ax, uz = v[b * 3 + 2] - az, vx = v[c * 3] - ax, vz = v[c * 3 + 2] - az, det = ux * vz - uz * vx;
        if (Math.abs(det) < 1e-4) continue;
        const y = v[a * 3 + 1], uy = v[b * 3 + 1] - y, vy = v[c * 3 + 1] - y, x0 = Math.min(0, ux, vx), x1 = Math.max(0, ux, vx), z0 = Math.min(0, uz, vz), z1 = Math.max(0, uz, vz);
        const step = Math.min(FINE, Math.max(0.08, Math.sqrt(Math.abs(det)) / 2)); // (a course may be narrower than the net it is looked at with)
        for (let gz = Math.ceil((az + z0) / step) * step - az; gz <= z1; gz += step) for (let gx = Math.ceil((ax + x0) / step) * step - ax; gx <= x1; gx += step) {
          const s = (gx * vz - gz * vx) / det, t = (gz * ux - gx * uz) / det;
          if (s >= 0 && t >= 0 && s + t <= 1) press(ax + gx, az + gz, y + s * uy + t * vy);
        }
      }
    }
    for (let k = 0; k < this.brim.length; k += 4) for (const off of cell < 0.5 ? [0.06, 0.18, 0.3, 0.42] : [cell / 2]) {
      const i = Math.floor((this.brim[k] - this.brim[k + 2] * off - cx + half) / cell), j = Math.floor((this.brim[k + 1] - this.brim[k + 3] * off - cz + half) / cell);
      if (i >= 0 && j >= 0 && i < n && j < n) h[j * n + i] = was[j * n + i] - deep;
    }
    return h;
  }
}

/** a step beside a road higher than this many metres is a wall and stays */
const CUT = 0.6;
/** how closely, in metres, a road is looked at between the middles of the ground's cells, and how far the ground may stand over it there and still be let down */
const FINE = 0.25, NEAR = 0.15;

/** How high the pavement stands, out of the picture of it that a world keeps. */
export const lifted = (up: Uint8Array, n: number, { cx, cz, half }: { cx: number; cz: number; half: number }, x: number, z: number): number => {
  const s = n / (half * 2), i = Math.floor((x - cx + half) * s), j = Math.floor((z - cz + half) * s);
  return i < 0 || j < 0 || i >= n || j >= n ? 0 : up[j * n + i] / 500;
};

/** how many numbers a point has in each file (a kerb's differ from world to world) */
export const POINTS = { road: ROAD_POINT, square: 9, paint: STRIP } as const;

export interface PavingAsk {
  /** the ground, the finest first; `sink`: which of them are let down */
  sheets: Sheet[]; sink: number[];
  /** the near ring, and how many cells a side `up` has */
  ring: { cx: number; cz: number; half: number }; n: number;
  road: { points: ArrayBuffer; index: ArrayBuffer; doc: CarriageDoc } | null;
  /** the rows of points beside the kerbs, where each street's begin, and the mats */
  kerbs: { points: ArrayBuffer; runs: number[][]; mats: number[][] } | null;
  squares: { points: ArrayBuffer; index: ArrayBuffer } | null;
  paint: ArrayBuffer | null;
  /** several squares in one list (`gathered`) */
  together?: boolean;
}
export interface PavingGot { road: Piece[]; stones: Piece[]; mats: Piece | null; squares: Piece[]; paint: Piece[]; up: Uint8Array; bed: BedLists | null; sunk: Float32Array[] }

export function paved(a: PavingAsk): PavingGot {
  const ground = new Lie(a.sheets), r = a.road && layRoad(new Float32Array(a.road.points), new Uint32Array(a.road.index), a.road.doc, ground), bed = r?.bed ?? null, w = new Laid(ground, a.ring, a.n, bed);
  if (a.kerbs) w.lay(new Float32Array(a.kerbs.points), a.kerbs.runs, a.kerbs.mats);
  if (a.squares) w.open(new Float32Array(a.squares.points), new Uint32Array(a.squares.index));
  const sunk = a.sink.map((i) => w.sunk(a.sheets[i], 0.14));
  const paint = a.paint ? layPaint(new Float32Array(a.paint), (x, z) => { const h = bed?.height(x, z), up = h === undefined || h === null ? w.lift(x, z) : 0; return (h ?? ground.height(x, z)) + (up < 0.062 ? up : 0) + 0.004; }) : []; // (lanes tarred from wall to wall lie two fingers high in their middle)
  const all = a.together ? gathered : (p: Piece[]): Piece[] => p;
  return { road: all(r?.pieces ?? []), stones: all(w.stones), mats: w.mats, squares: all(w.squares), paint: all(paint), up: w.up, bed: bed?.lists ?? null, sunk };
}
