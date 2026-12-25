// Ledges, overhangs and corners for a wall that the eye comes near. A world keeps its cliffs in steps of two to five metres, all that a survey from
// the air can vouch for and all that is seen from across a valley. As the eye comes closer the squares of that mesh are cut finer here, and the wall is
// given what such rock is like and no survey sees, since it lies under the brinks: beds that hold stand out, the weak ones between them are eaten
// back, the last hard bed makes a cap, and joints cut it all into bays. It is worked out from the place alone, so the same wall is the same every time.
import { ease, room as spare } from './bulge';
import type { StoneDoc } from './stone';

export interface HewDoc {
  /** 0 one mass of rock, 1 flat beds; metres of beds before they come round again, and how they dip */
  bedded: number; kind?: string; pile: number; dip: [number, number];
  /** which way the top of a bed looks, where they do not lie nearly flat */
  lie?: number[];
  /** the packs of beds that weather eats into: from, to, and how weak (0 to 1) */
  weak?: number[][];
  /** its mesh is already set out in blocks (photocopy/blocks.py) */
  blocks?: boolean;
  /** one smooth skin from the crest to the foot, as a desert's bare dome has: nothing broken lies on it and nothing grows there */
  whole?: boolean;
  /** each bed's top, and how hard it is (0 to 1) */
  layers?: number[][];
  /** the middle of clefts whose width was told, x and z in turn: there the rock's big forms stand out little (`room` in bulge.ts) */
  tight?: number[];
  /** it was the wind that rubbed it: such rock bears little of the film that water leaves */ wind?: boolean;
}

/** what is known of each corner of a wall besides which way it looks now, in the order in which it is handed on */
export const REST = ['nk', 'paint', 'way', 'who', 'big', 'gk'];
const WIDE = 4; // metres
/** how much of a wall of each kind stands in courses (photocopy/cliffs.py) */
const COURSES: Record<string, number> = { turbidite: 0.5, basalt: 0.55, sandstone: 0.55, limestone: 0.5, karst: 0.3, tuff: 0.05, conglomerate: 0.35, chalk: 0.3 };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const chaos = (i: number, j: number) => { const h = Math.imul(i ^ 0x5bf03635, 0x27d4eb2d) ^ Math.imul(j + 0x165667b1, 0x9e3779b1), k = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((k ^ (k >>> 13)) >>> 0) / 4294967296; };

const SIDE = 32;
let lattice: Float32Array | null = null;
/** Smooth random numbers in space, about -1 to 1. */
function wave(x: number, y: number, z: number): number {
  if (!lattice) { lattice = new Float32Array(SIDE ** 3); for (let i = 0; i < lattice.length; i++) lattice[i] = chaos(i, 77) * 2 - 1; }
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k), m = SIDE - 1;
  const at = (i: number, j: number, k: number) => lattice![((i & m) * SIDE + (j & m)) * SIDE + (k & m)];
  const line = (j: number, k: number) => { const p = at(i, j, k); return p + (at(i + 1, j, k) - p) * a; };
  const flat = (k: number) => { const p = line(j, k); return p + (line(j + 1, k) - p) * b; };
  const p = flat(k);
  return p + (flat(k + 1) - p) * c;
}

/** Bays between joints that go straight down: a number for the one a place is in, and metres to its edge. */
function bay(x: number, z: number, size: number, salt: number): [number, number] {
  const X = x / size, Z = z / size, I = Math.floor(X), J = Math.floor(Z);
  let d1 = 9, d2 = 9, who = 0;
  for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) {
    const r = chaos(i + salt, j), s = chaos(j - salt, i), d = Math.max(Math.abs(i + 0.15 + 0.7 * r - X), Math.abs(j + 0.15 + 0.7 * s - Z));
    if (d < d1) { d2 = d1; d1 = d; who = (r * 7.13 + s * 3.7) % 1; } else if (d < d2) d2 = d;
  }
  return [who, (d2 - d1) * size * 0.5];
}

/** A number (0 to 1) for each piece of a line cut every `size` metres or so, going over from one to the next within `soft` metres. */
function pieces(x: number, size: number, soft: number, who: number): [number, number] {
  const at = x / size + chaos(who, 5) * 9, i = Math.floor(at), t = (at - i) * size, near = t < size - t ? -1 : 1, d = near < 0 ? t : size - t;
  const own = chaos(i, who), next = chaos(i + near, who);
  return [own + (next - own) * 0.5 * (1 - smooth(0, soft, d)), d];
}

/** The same for beds that stand on end, as slate and folded sandstone do: slabs side by side, each broken off across at places of its own, with slots
 *  where the weak ones between them have gone. They cut the outline of a headland as well as its face. */
function slabs(doc: HewDoc): (x: number, y: number, z: number, cell: number, n: number[]) => [number, number] {
  const b = doc.lie!, L = doc.layers ?? [], P = doc.pile, h = Math.hypot(b[0], b[2]) || 1, along = [-b[2] / h, 0, b[0] / h], up = [b[1] * along[2], b[2] * along[0] - b[0] * along[2], -b[1] * along[0]];
  // beds thinner than a stride hold together with the next ones
  const gather = (least: number): number[][] => {
    const packs: number[][] = [];
    for (let i = 0, lo = 0, hard = 0; i < L.length; i++) {
      hard = Math.max(hard, L[i][1]);
      if (L[i][0] - lo < least * (0.7 + 0.9 * chaos(packs.length, 3)) && i < L.length - 1) continue;
      packs.push([L[i][0], hard * 0.6 + L[i][1] * 0.4, L[i][0] - lo]);
      lo = L[i][0]; hard = 0;
    }
    return packs;
  };
  return lay(gather(1.1), 3);

  function lay(packs: number[][], salt: number): (x: number, y: number, z: number, cell: number, n: number[]) => [number, number] {
    const M = packs.length;
    return (x, y, z, cell, n) => {
      if (!M) return [0, 0];
      const sway = 1.1 * wave(x / 31, y / 31, z / 31) + 0.2 * wave(x / 6 + 9, y / 6, z / 6), s = (((b[0] * x + b[1] * y + b[2] * z + sway) % P) + P) % P;
      let i = 0, e = M - 1;
      while (i < e) { const m = (i + e) >> 1; if (packs[m][0] < s) i = m + 1; else e = m; }
      // metres of bed that one square goes across, and no step comes sharper than that
      const turn = Math.sqrt(Math.max(0, 1 - (n[0] * b[0] + n[1] * b[1] + n[2] * b[2]) ** 2)), soft = Math.max(0.4 * turn, 0.14, 1.3 * cell * turn); // (nor steeper than about one to one: what juts out further than it is wide is a spike)
      const edge = Math.max(0.4, 1.3 * cell), u = along[0] * x + along[2] * z + 0.5 * wave(x / 7, y / 7 + 3, z / 7), v = up[0] * x + up[1] * y + up[2] * z + 0.5 * wave(x / 7 + 4, y / 7, z / 7);
      const stands = (k: number): [number, number, number] => {
        const [top, hard, thick] = packs[k], a = pieces(u, (3.5 + 6 * chaos(k, salt)), edge, k * 7 + salt), c = pieces(v, (3 + 7 * chaos(k, salt + 1)), edge, k * 7 + salt + 1);
        return [clamp(0.26 * thick, 0.12, 0.7) * (1.5 * (hard - 0.5) + 0.3 * (a[0] - 0.5) + 0.3 * (c[0] - 0.5)) * clamp((thick / Math.max(0.1, cell * turn) - 0.7) / 1.2), Math.min(a[1], c[1]), top - thick];
      };
      const own = stands(i), lo = s - own[2], hi = packs[i][0] - s, beside = stands((i + (lo < hi ? M - 1 : 1)) % M), d = Math.min(lo, hi);
      const open = clamp(wave(x / 11 + 2, y / 11, z / 11) * 2 + 0.55), slot = Math.exp(-((d / Math.max(0.16, soft * 0.7)) ** 2)) * open, crack = Math.exp(-((own[1] / Math.max(0.16, cell * 0.45)) ** 2)) * open;
      return [own[0] + (beside[0] - own[0]) * 0.5 * (1 - smooth(0, soft, d)) - 0.33 * slot - 0.18 * crack + 0.2 * wave(x / 2.3, y / 2.3, z / 2.3) * clamp(2.2 - cell), clamp(0.55 * slot + 0.3 * crack)];
    };
  }
}

/** How many directions the stone is laid along (photocopy/strata.py). */
const WAYS = 8;

/** How far the beds of a photographed wall stand out, metres, where its picture shows them light and dark: the same picture in the same place as the
 *  shader hangs it (stone.ts). `way` is where the wall looks and how much of the second picture it wears, `who` the two of them. */
export function shown(S: StoneDoc, bytes: Uint8Array): (x: number, y: number, z: number, way: number[], who: number[], cell: number) => number {
  const size = S.ledges!.size, LEDGE = S.ledges!.px ?? 0.25, from: number[] = [];
  size.reduce((n, [w, h], i) => { from[i] = n; return n + w * h; }, 0);
  const read = (i: number, px: number, u: number, y: number, round: boolean): number => {
    const [w, h] = size[i], k = px / LEDGE, r0 = (Math.abs(S.top - y) / LEDGE) % (2 * h), r = clamp(Math.min(r0, 2 * h - r0) - 0.5, 0, h - 1.001), c0 = u * k - 0.5;
    const c = round ? ((c0 % w) + w) % w : clamp(c0, 0, w - 1.001), a = Math.floor(r), b = Math.floor(c), f = r - a, g = c - b, at = (r: number, c: number) => bytes[from[i] + r * w + (round ? c % w : c)];
    return ((at(a, b) * (1 - g) + at(a, b + 1) * g) * (1 - f) + (at(a + 1, b) * (1 - g) + at(a + 1, b + 1) * g) * f - 128) / 100;
  };
  const stone = (x: number, y: number, z: number, way: number[]): number => {
    const f = ((((Math.atan2(way[1], way[0]) / Math.PI + 1.5) % 1) + 1) % 1) * WAYS, k = Math.floor(f), t = clamp((f - k - 0.5) / 0.3 + 0.5);
    const one = (m: number) => { const a = (m * Math.PI) / WAYS; return read(0, 1, x * Math.cos(a) + z * Math.sin(a) + S.slide[m], y, true); };
    return one(k % WAYS) * (1 - t) + one((k + 1) % WAYS) * t;
  };
  const one = (i: number, x: number, y: number, z: number, way: number[]) => { const q = S.walls?.each[i]; return q ? read(i + 1, 1, x * q.run[0] + z * q.run[1] - q.start, y, false) : stone(x, y, z, way); };
  // a square cannot hold what is lower than itself: there the ledges are the middle of what it covers
  return (x, y, z, way, who, cell) => {
    const t = clamp(way[2]), at = (y: number) => one(who[0], x, y, z, way) * (1 - t) + (t > 0 ? one(who[1], x, y, z, way) * t : 0);
    return cell < 0.4 ? at(y) : (at(y - cell / 3) + at(y) + at(y + cell / 3)) / 3;
  };
}

/** Metres that the rock stands out of the mesh at a place, less than nothing where it is eaten back; and how deep in a hollow the place is. */
export function carver(doc: HewDoc, blocks: Blocks, ends: boolean): (x: number, y: number, z: number, under: number, sheer: number, cell: number, n: number[]) => [number, number] {
  if (ends) {
    const lay = doc.lie ? slabs(doc) : null;
    return (x, y, z, _under, _sheer, cell, n) => {
      const [a, joint] = blocks.out(x, y, z, n, cell, 2.4), [b, crack] = blocks.chips(x, y, z, cell), c = lay ? lay(x, y, z, cell, n) : [0, 0], open = clamp(wave(x / 11 + 2, y / 11, z / 11) * 2 + 0.55);
      return [a + b + c[0] * 0.6 - (0.7 * joint + 0.12 * crack) * open, clamp((0.5 * joint + 0.2 * crack) * open + c[1] * 0.6)];
    };
  }
  const B = Math.max(doc.bedded, COURSES[doc.kind ?? ''] ?? 0), W = doc.weak ?? [], L = doc.layers ?? [], P = doc.pile;
  const find = (q: number[][], k: number, s: number) => { let a = 0, b = q.length - 1; while (a < b) { const m = (a + b) >> 1; if (q[m][k] < s) a = m + 1; else b = m; } return a; };
  // deepest right under the roof, and running out to nothing over what has fallen from it
  const hollow = (t: number, roof: number) => Math.min(1, t / 0.75) ** 1.3 * clamp((1 - t) / roof);
  // a rock that parts nowhere has neither beds nor blocks: it swells and hollows, and that is all
  if (doc.whole) return (x, y, z, under, sheer, cell) => [(0.35 * wave(x / 3.1, y / 4.3, z / 3.1) * clamp(2.2 - cell) + 0.35) * (0.35 + 0.65 * sheer), 0];
  return (x, y, z, under, sheer, cell, n) => {
    const sway = 0.9 * wave(x / 37, y / 60, z / 37) + 0.12 * wave(x / 4 + 9, y / 9, z / 4), [who, edge] = bay(x + 1.5 * wave(x / 9, y / 14, z / 9), z + 1.5 * wave(x / 9 + 5, y / 14, z / 9), 7.5, 31);
    // (each bay breaks off at a height of its own)
    const lies = y + doc.dip[0] * x + doc.dip[1] * z + sway, s = ((lies % P) + P) % P, weak = (((lies + 2.4 * (who - 0.5)) % P) + P) % P;
    const flat = Math.hypot(n[0], n[2]) || 1, [face, joint] = blocks.out(x, y, z, [n[0] / flat, 0, n[2] / flat], cell, 1.8);
    let out = 0, deep = 0;
    if (B > 0.1 && W.length) {
      const [a, b, much] = W[find(W, 1, weak)], tall = b - a, here = clamp(wave(x / 41, y / 23, z / 41) * 2.6 + 0.8 * B - 0.25);
      if (weak > a) deep = hollow((weak - a) / tall, 0.05 + (0.3 * cell) / tall) * much * Math.min(1.2 + 0.45 * tall, 3.6) * here * (0.55 + 0.75 * who);
      // the last hard bed is a cap with the deepest hollow under it
      const cap = 1.4 + 2.6 * clamp(wave(x / 53 + 3, 0.5, z / 53) + 0.4) + 0.8 * who, low = 2.4 + 3 * clamp(wave(x / 29 + 7, 0.5, z / 29) + 0.5);
      if (under > cap) deep = Math.max(deep, hollow(1 - clamp((under - cap) / low), 0.05 + (0.3 * cell) / low) * 2.8 * clamp(wave(x / 33 + 1, 0.5, z / 33) * 1.8 + 0.7) * (0.5 + 0.8 * who));
      if (L.length) {
        // and bed by bed: the harder the further out, with a sharp lower edge
        const i = find(L, 0, s), lo = i ? L[i - 1][0] : 0, thick = L[i][0] - lo, fine = clamp((thick / cell - 0.8) / 1.4), t = (s - lo) / thick;
        out += fine * ((L[i][1] - 0.5) * 1.9 - 0.45 * smooth(0.55, 1, t) - 0.3 * Math.exp(-(((s - lo) / Math.max(0.16, cell * 0.4)) ** 2)));
      }
      const k = clamp((B - 0.1) / 0.4);
      deep *= k * sheer;
      out *= k;
    }
    // each bay stands a little before or behind its neighbours, and the joint between them is open here and there
    const slab = chaos(Math.floor(who * 65536), Math.floor((y + sway * 4 + who * 40) / (11 + 9 * (1 - B))));
    out += (slab - 0.5) * 0.4 + face;
    const crack = Math.exp(-((edge / Math.max(0.22, cell * 0.45)) ** 2)) * clamp(wave(x / 13 + 2, y / 21, z / 13) * 1.8 + 0.4);
    out -= crack * 0.3 + joint * 0.3;
    out += 0.35 * wave(x / 3.1, y / (3.1 - 1.4 * B), z / 3.1) * clamp(2.2 - cell);
    return [(out + 0.35) * (0.35 + 0.65 * sheer) + 0.9 * sheer * clamp((B - 0.1) / 0.4) - deep, clamp(deep / 4 + crack * 0.3)];
  };
}

/** A square of the wall as it came: its corners, what else is known of each (by name), its triangles, and metres from each corner to where the rock ends. */
export interface Rock { at: Float32Array; idx: Uint32Array; far: Float32Array; rest: Known[] }
export interface Known { name: string; a: Float32Array | Int8Array | Uint8Array; w: number; norm: boolean }
/** One that has been cut: the same of the new corners, the box they fill (least and greatest) and the ball round them. */
export interface Cut { at: Float32Array; idx: Uint32Array; rest: Known[]; box: number[]; ball: number[] }
/** What a wall is cut by: how the rock lies, the triangles of falling water it may not stand out into, and the ledges that photographs show. */
export interface Wall { doc: HewDoc; falls: Float32Array | null; seen: { stone: StoneDoc; ledges: Uint8Array } | null }

interface Tile extends Rock {
  /** how wide its squares are, and the box it fills */
  cell: number; box: number[];
  /** edges that a neighbour may share: by place, their two ends */
  rim?: Map<string, [number, number]>;
}

/** The box round some corners: least x, y, z, greatest x, y, z. */
function boxOf(P: Float32Array): number[] {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let e = 0; e < 3; e++) { const v = P[i + e]; if (v < b[e]) b[e] = v; if (v > b[e + 3]) b[e + 3] = v; }
  return b;
}
export const meet = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => !(b[3] < a[0] || b[0] > a[3] || b[4] < a[1] || b[1] > a[4] || b[5] < a[2] || b[2] > a[5]);
/** How wide the squares of a mesh are, in the middle. */
export function widthOf(P: Float32Array, I: Uint32Array): number {
  const m = Math.min(I.length / 6, 300), by = Math.floor(I.length / 6 / m) * 6;
  let cell = 0;
  for (let i = 0; i < m; i++) { const p = I[i * by] * 3, q = I[i * by + 1] * 3; cell += Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]) / m; }
  return cell;
}

const near = (q: number) => { const r = q * 8, i = Math.round(r), d = r - i; return Math.abs(d) > 0.4 ? [i, i + Math.sign(d)] : [i]; };

/** Where corners were pushed past one another a face lies on its back, and hangs out of the wall as a torn ribbon. Those go back, by halves, until it
 *  lies as it did; but not the corners that another tile shares. */
export function unfold(idx: ArrayLike<number>, base: Float32Array, xyz: Float32Array, dir: Float32Array, push: Float32Array, held: ReadonlySet<number>): number {
  const n = [0, 0, 0], m = [0, 0, 0], over = new Uint8Array(push.length);
  const facing = (P: Float32Array, i: number, o: number[]) => {
    const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx;
    return Math.hypot(o[0], o[1], o[2]);
  };
  let left = 0;
  for (let turn = 0; turn < 6; turn++) {
    left = 0;
    over.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      const p = facing(base, i, n), q = facing(xyz, i, m);
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < -0.15 * p * q) { left++; for (let e = 0; e < 3; e++) over[idx[i + e]] = 1; }
    }
    if (!left) break;
    for (let k = 0; k < push.length; k++) if (over[k] && push[k] === push[k] && !held.has(k)) { push[k] *= 0.5; for (let e = 0; e < 3; e++) xyz[k * 3 + e] = base[k * 3 + e] + dir[k * 3 + e] * push[k]; }
  }
  return left;
}

/** No corner stands further out than `most` metres for each metre to the next one: a step as wide as one square is drawn as a spike. The corners that
 *  another tile shares stay, and the rest settle between them. */
export function settle(idx: ArrayLike<number>, base: Float32Array, push: Float32Array, held: ReadonlySet<number>, most: number): void {
  const E: number[] = [], room: number[] = [], stays = new Uint8Array(push.length);
  for (const k of held) stays[k] = 1;
  for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = idx[i + e], b = idx[i + ((e + 1) % 3)];
    if (a > b || push[a] !== push[a] || push[b] !== push[b]) continue; // (an edge has a triangle on either side, and goes the other way in the second)
    E.push(a, b);
    room.push(most * Math.hypot(base[a * 3] - base[b * 3], base[a * 3 + 1] - base[b * 3 + 1], base[a * 3 + 2] - base[b * 3 + 2]));
  }
  for (let turn = 0; turn < 12; turn++) {
    let worst = 0;
    for (let q = 0; q < room.length; q++) {
      const i = turn & 1 ? room.length - 1 - q : q, a = E[i * 2], b = E[i * 2 + 1], d = push[a] - push[b], over = Math.abs(d) - room[i];
      if (over <= 0) continue;
      worst = Math.max(worst, over);
      const by = Math.sign(d) * over, all = stays[a] ? (stays[b] ? 0 : 1) : stays[b] ? 0 : 0.5; // the share that the second one moves
      push[b] += by * all;
      if (!stays[a]) push[a] -= by * (1 - all);
    }
    if (worst < 0.02) break;
  }
}

/** A line cut into pieces about `size` long, none like the next: which one a place is in, metres to its nearer end, and the one across that. (Asked a dozen times for each corner of
 *  a wall while the eye is on its way, so it hands nothing new back but leaves it in `piece`.) */
const piece = { at: 0, edge: 0, next: 0 };
function cutUp(x: number, size: number, salt: number): number {
  const u = x / size;
  let i = Math.floor(u), a = i + 0.38 * (2 * chaos(i, salt) - 1), b = i + 1 + 0.38 * (2 * chaos(i + 1, salt) - 1);
  if (u < a) { i--; b = a; a = i + 0.38 * (2 * chaos(i, salt) - 1); } else if (u >= b) { i++; a = b; b = i + 1 + 0.38 * (2 * chaos(i + 1, salt) - 1); }
  const lo = u - a, hi = b - u;
  piece.at = i; piece.edge = Math.min(lo, hi) * size; piece.next = lo < hi ? i - 1 : i + 1;
  return i;
}
/** 1 at a joint, and nothing a few times `wide` from it. */
const seam = (d: number, wide: number) => (d > 3 * wide ? 0 : Math.exp(-((d / wide) ** 2)));
const name = (i: number, j: number, k: number) => ((i & 65535) * 65536 + (j & 65535)) * 65536 + (k & 65535);

/** Which way the sides of its blocks look, along the beds, up them, and out of them; and how large a block is that way. */
export function layOut(lie?: readonly number[], level?: readonly number[]): { axes: (readonly number[])[]; size: readonly [number, number, number] } {
  const b: readonly number[] = level ? [level[0], 1, level[1]] : lie ?? [0.36, 0.42, 0.833], h = level ? 0 : Math.hypot(b[0], b[2]), a = h ? [-b[2] / h, 0, b[0] / h] : [0.83, 0, 0.56];
  return { axes: [a, h ? [b[1] * a[2], b[2] * a[0] - b[0] * a[2], -b[1] * a[0]] : [-a[2], 0, a[0]], b], size: level ? [20, 20, 8] : lie ? [9, 40, 4.6] : [15, 19, 8.5] };
}

/** Whether a rock comes away in blocks that way, its beds standing on end or there being none, and not in level courses. */
export const loose = (doc: HewDoc): boolean => !doc.whole && (!!doc.lie || Math.max(doc.bedded, COURSES[doc.kind ?? ''] ?? 0) < 0.1);

/** Rock breaks along planes. A survey knows a wall by a point every metre or two, and what is drawn between them flows like wax; but such a wall is made of blocks,
 *  parted by its beds and by two sets of joints across them, and each of them ends in one flat face. So all that was measured of a block is taken together for one
 *  plane, turned toward the rock's own planes where it nearly lies in one, and every corner is moved onto the plane of its block. photocopy/blocks.py lays out the
 *  same blocks on the whole wall before it is stored, for whoever looks from afar. */
export class Blocks {
  /** along the beds, up them, and out of them; and how large a block is that way */
  private readonly axes: (readonly number[])[];
  private readonly size: readonly [number, number, number];
  private readonly sum = new Map<number, number[]>();
  /** `level`: how its beds dip, where they lie nearly flat. Then a block is a piece of a bed with an upright face, and the next bed's stands a step before or behind it. */
  constructor(lie?: readonly number[], private readonly level?: readonly number[], private readonly made = false) {
    ({ axes: this.axes, size: this.size } = layOut(lie, level));
  }

  /** The block that a place is in, metres to its nearest side, and the one across that. `part`: of blocks so much smaller. */
  at(x: number, y: number, z: number, part = 1): [number, number, number] {
    const w = 0.35 * wave(x / 23, y / 23, z / 23), [a, u, b] = this.axes, [sa, su, sb] = this.size;
    const A = (a[0] * x + a[1] * y + a[2] * z + 2 * w) * part, U = (u[0] * x + u[1] * y + u[2] * z + 2 * w) * part, B = (b[0] * x + b[1] * y + b[2] * z + w) * part;
    const k = cutUp(B, sb, 11), dk = piece.edge, kn = piece.next, i = cutUp(A, sa, k * 5 + 1), di = piece.edge, im = piece.next, j = cutUp(U, su, k * 5 + 2 + i * 131), dj = piece.edge, jn = piece.next, d = Math.min(di, dj, dk);
    let next: number;
    if (d === dk) { const m = cutUp(A, sa, kn * 5 + 1); next = name(m, cutUp(U, su, kn * 5 + 2 + m * 131), kn); } else next = d === di ? name(im, cutUp(U, su, k * 5 + 2 + im * 131), k) : name(i, jn, k);
    return [name(i, j, k), d / part, next];
  }

  /** A corner that was measured, and which way the wall looks there. */
  add(x: number, y: number, z: number, n: ArrayLike<number>, o: number): void {
    const [id] = this.at(x, y, z), q = this.sum.get(id);
    if (q) { q[0] += x; q[1] += y; q[2] += z; q[3] += n[o]; q[4] += n[o + 1]; q[5] += n[o + 2]; q[6]++; } else this.sum.set(id, [x, y, z, n[o], n[o + 1], n[o + 2], 1, 0]);
  }

  private plane(id: number): number[] | null {
    const q = this.sum.get(id);
    if (!q || q[6] < 3) return null;
    if (!q[7]) {
      for (let e = 0; e < 3; e++) q[e] /= q[6];
      if (this.level) q[4] = 0;
      const l = Math.hypot(q[3], q[4], q[5]) || 1, m = [q[3] / l, q[4] / l, q[5] / l], much = this.made ? 0 : 1;
      let best = 0, by = this.axes[0];
      for (const a of this.axes) { const d = a[0] * m[0] + a[1] * m[1] + a[2] * m[2]; if (Math.abs(d) > Math.abs(best)) { best = d; by = a; } }
      const pull = 1.6 * smooth(0.72, 0.92, Math.abs(best)) * Math.sign(best), r = [0, 1, 2].map((e) => m[e] + (by[e] * pull + (this.level ? 0.12 : 0.24) * (chaos(id % 65521, 40 + e) - 0.5)) * much), k = Math.hypot(r[0], r[1], r[2]);
      for (let e = 0; e < 3; e++) q[3 + e] = r[e] / k;
      q[7] = 1;
    }
    return q;
  }

  /** Metres along `D` from a place to the plane of a block. */
  private to(id: number, x: number, y: number, z: number, D: number[], most: number): number {
    const q = this.plane(id);
    if (!q) return 0;
    return clamp(((q[0] - x) * q[3] + (q[1] - y) * q[4] + (q[2] - z) * q[5]) / Math.max(0.45, D[0] * q[3] + D[1] * q[4] + D[2] * q[5]), -most, most) + (this.made ? 0 : 1.1 * (chaos(id % 65521, 9) - 0.5));
  }

  /** How far along `D` a place lies from the plane of its block, metres, and how near it is to a joint. */
  out(x: number, y: number, z: number, D: number[], cell: number, most: number): [number, number] {
    const [id, d, other] = this.at(x, y, z), t = 0.5 * (1 - smooth(0, Math.max(0.35, 1.2 * cell), d)), own = this.to(id, x, y, z, D, most);
    return [t > 0 ? own * (1 - t) + this.to(other, x, y, z, D, most) * t : own, seam(d, Math.max(0.2, cell * 0.5))];
  }

  /** And each is broken up in the same way into some a quarter as wide, that stand a hand or two before or behind each other. */
  chips(x: number, y: number, z: number, cell: number): [number, number] {
    // (most of them are level with the next. One that stands a finger's breadth before it is level too: its side was a thin dark line across stone and turf, drawn with a ruler)
    const [id, d, other] = this.at(x, y, z, 4), to = (id: number) => { const r = chaos(id % 65521, 3), out = 0.7 * (r - 0.5) * r; return out * smooth(0.04, 0.09, Math.abs(out)); }, own = to(id), next = to(other), t = 0.5 * (1 - smooth(0, Math.max(0.12, 1.2 * cell), d));
    return [(own * (1 - t) + next * t) * clamp(2.4 - 1.6 * cell), seam(d, Math.max(0.1, cell * 0.5)) * clamp(1.6 - cell) * smooth(0.02, 0.07, Math.abs(own - next))];
  }
}

/** Cuts the squares of a wall finer. All of it is sums on plain lists, done in a worker of its own (hew-worker.ts), where what was summed up of the whole wall stays;
 *  hewn.ts says which are to be cut. */
export class Hew {
  private readonly tiles: Tile[] = [];
  private readonly brink = new Map<number, number>();
  /** which way the rock looks as a whole, summed up every few metres */
  private readonly broad = new Map<number, [number, number, number]>();
  private readonly carve: ReturnType<typeof carver>;
  /** its beds stand on end, or it has none: it comes away in blocks that are pushed straight out of the wall, not level */
  private readonly ends: boolean;
  private readonly blocks: Blocks;
  /** metres in and out at most. A wall whose mesh is set out in blocks already only has its edges sharpened: moved as far again, its blocks hang over each
   *  other, and all that is seen of them are undersides */
  private readonly most: readonly [number, number];
  /** how far out a wall may stand at a place */
  private readonly free: (x: number, y: number, z: number) => number;
  private readonly ledges: ReturnType<typeof shown> | null;

  constructor({ doc, falls, seen }: Wall) {
    this.free = spare(falls, doc.tight, 0.04, 11); // (water has rubbed the walls of a cleft smooth: they swell and hollow, and nothing has broken off them in pieces)
    this.ledges = seen ? shown(seen.stone, seen.ledges) : null;
    this.blocks = loose(doc) ? new Blocks(doc.lie, undefined, doc.blocks) : new Blocks(undefined, doc.dip, doc.blocks);
    this.ends = loose(doc);
    this.most = doc.blocks && this.ends ? [0.45, 0.6] : [2, 2.6];
    this.carve = carver(doc, this.blocks, this.ends);
  }

  private static key(x: number, z: number): number { return Math.round(x / 6) * 65536 + Math.round(z / 6); }

  add(rock: Rock): void {
    const { at: P, far, rest } = rock;
    this.tiles.push({ ...rock, cell: widthOf(P, rock.idx), box: boxOf(P) });
    for (let k = 0; k < P.length; k += 3) { const id = Hew.key(P[k], P[k + 2]), y = this.brink.get(id); if (y === undefined || y < P[k + 1]) this.brink.set(id, P[k + 1]); }
    const B = rest.find((q) => q.name === 'gk')?.a;
    if (B) for (let k = 0; k < far.length; k++) {
      const id = Hew.node(Math.round(P[k * 3] / WIDE), Math.round(P[k * 3 + 1] / WIDE), Math.round(P[k * 3 + 2] / WIDE)), q = this.broad.get(id) ?? [0, 0, 0];
      for (let e = 0; e < 3; e++) q[e] += B[k * 4 + e];
      this.broad.set(id, q);
      this.blocks.add(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], B, k * 4);
    }
  }

  /** Which way the rock about a place looks, all its bumps taken together. Two corners side by side are pushed out alike by it, in whichever tile they are. */
  private looks(x: number, y: number, z: number): [number, number, number] {
    const i = Math.floor(x / WIDE), j = Math.floor(y / WIDE), k = Math.floor(z / WIDE), n: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const a = i + (c & 1), b = j + ((c >> 1) & 1), d = k + (c >> 2), q = this.broad.get(Hew.node(a, b, d));
      if (!q) continue;
      const w = ((1 - Math.abs(x / WIDE - a)) * (1 - Math.abs(y / WIDE - b)) * (1 - Math.abs(z / WIDE - d))) / (Math.hypot(q[0], q[1], q[2]) || 1);
      for (let e = 0; e < 3; e++) n[e] += q[e] * w;
    }
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }

  private static node(i: number, j: number, k: number): number { return ((i + 32768) * 65536 + k + 32768) * 4096 + (j & 4095); }

  /** The highest rock within a dozen metres. */
  private top(x: number, z: number): number {
    let y = -1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) y = Math.max(y, this.brink.get(Hew.key(x + a * 6, z + b * 6)) ?? -1e9);
    return y;
  }

  private rim(t: Tile): Map<string, [number, number]> {
    if (t.rim) return t.rim;
    const P = t.at, I = t.idx, n = P.length / 3, uses = new Map<number, number>();
    for (let i = 0; i < I.length; i += 6) { const v = [I[i], I[i + 1], I[i + 2], I[i + 5]]; for (let e = 0; e < 4; e++) { const a = v[e], b = v[(e + 1) % 4], k = Math.min(a, b) * n + Math.max(a, b); uses.set(k, (uses.get(k) ?? 0) + 1); } }
    t.rim = new Map();
    for (const [k, u] of uses) if (u === 1) { const a = Math.floor(k / n), b = k % n; t.rim.set([0, 1, 2].map((e) => Math.round((P[a * 3 + e] + P[b * 3 + e]) * 4)).join(','), [a, b]); }
    return t.rim;
  }

  /** One of them (in the order they were added) cut anew, into `cuts` of it each way; the others are, or will be, cut into so many of theirs (1: carved but not cut, 0: left as it came). */
  finer(which: number, cuts: ArrayLike<number>): Cut {
    const t = this.tiles[which], c = cuts[which], P = t.at, I = t.idx, quads = I.length / 6, n = P.length / 3, had = (name: string) => t.rest.find((q) => q.name === name);
    const G = ((this.ends && had('gk')) || had('bk'))!.a;
    const rest = REST.flatMap((name) => had(name) ?? []);
    // how finely each edge on the rim may be cut: as finely as whoever is on its other side
    const mates = this.tiles.map((_, i) => i).filter((i) => i !== which && meet(this.tiles[i].box, t.box)), edgeCuts = new Map<number, number>();
    for (const [, [a, b]] of this.rim(t)) {
      const at = [0, 1, 2].map((e) => near((P[a * 3 + e] + P[b * 3 + e]) / 2));
      let k = 0;
      for (const q of mates) { const r = this.rim(this.tiles[q]); if (at[0].some((x) => at[1].some((y) => at[2].some((z) => r.has(`${x},${y},${z}`))))) { k = cuts[q]; break; } }
      edgeCuts.set(Math.min(a, b) * n + Math.max(a, b), Math.min(k, c)); // (0: nobody is, and the rock ends)
    }
    const inner = c - 1, most = n + quads * (inner * inner + 4 * inner), xyz = new Float32Array(most * 3), base = new Float32Array(most * 3), dir = new Float32Array(most * 3), push = new Float32Array(most), dark = new Float32Array(most);
    const out = rest.map((q) => new (q.a.constructor as { new(n: number): Float32Array })(most * q.w));
    let count = n;
    const face = (k: number) => { const x = G[k * 4], y = G[k * 4 + 1], z = G[k * 4 + 2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    const W = rest.find((q) => q.name === 'way')?.a, O = rest.find((q) => q.name === 'who')?.a, V = this.carve, cell = t.cell / c, held = c === 1 && !this.ends && t.cell < 1; // (a mesh that came this fine was carved where it was made,
    const fine = this.ends ? 1 : clamp(t.cell - 0.35, 0.12, 1); // and has its ledges: cut finer it only gets what is smaller than its squares)
    /** A corner of the new mesh, `f` of the way between four of the old. */
    const lay = (id: number, v: number[], f: number[], still: boolean): number => {
      const o = id * 3, p = [0, 0, 0], N = [0, 0, 0];
      let far = 0, seen = 0;
      const F = v.map(face);
      v.forEach((k, i) => { for (let e = 0; e < 3; e++) { p[e] += P[k * 3 + e] * f[i]; N[e] += F[i][e] * f[i]; } far += t.far[k] * f[i]; if (W) seen += Math.max(0, W[k * 4 + 2] / 127) * f[i]; });
      // rounded as its normals say, or the old squares would show
      const r = [0, 0, 0];
      v.forEach((k, i) => { const d = F[i][0] * (p[0] - P[k * 3]) + F[i][1] * (p[1] - P[k * 3 + 1]) + F[i][2] * (p[2] - P[k * 3 + 2]); for (let e = 0; e < 3; e++) r[e] += F[i][e] * d * f[i]; });
      const l = Math.hypot(N[0], N[1], N[2]) || 1;
      const round = 0.6 * smooth(0.76, 0.95, l); // (but not over a sharp corner, such as a brink: that would raise a pale sail over the turf)
      for (let e = 0; e < 3; e++) { N[e] /= l; base[o + e] = p[e] - round * r[e]; }
      rest.forEach((q, m) => { for (let e = 0; e < q.w; e++) { let s = 0; if (q.name === 'who') s = q.a[v[0] * q.w + e]; else v.forEach((k, i) => { s += q.a[k * q.w + e] * f[i]; }); out[m][id * q.w + e] = s; } });
      // things stand on ledges, so those stay; the rest moves level where beds lie level, and straight out where they stand on end
      const flat = Math.hypot(N[0], N[2]) || 1, steep = (this.ends ? smooth(0.95, 0.75, N[1]) : smooth(0.74, 0.44, N[1])), carved = held ? 0 : steep * (1 - seen);
      let much = carved;
      if (this.ends) { // (out of the wall as a whole: what its own bumps look towards would cross)
        const D = this.looks(base[o], base[o + 1], base[o + 2]);
        for (let e = 0; e < 3; e++) dir[o + e] = D[e];
        much *= smooth(0.15, 0.7, N[0] * D[0] + N[1] * D[1] + N[2] * D[2]); // (and what looks another way than all the rest would only be dragged along)
      } else { // (level, and as the wall looks as a whole: on broken ledges its corners look every way, and pushed metres apart they were great shards that hung over the abyss)
        const D = this.looks(base[o], base[o + 1], base[o + 2]), h = Math.hypot(D[0], D[2]), one = h > 0.25;
        dir[o] = one ? D[0] / h : N[0] / flat; dir[o + 1] = 0; dir[o + 2] = one ? D[2] / h : N[2] / flat;
        much *= smooth(0.1, 0.6, (N[0] * dir[o] + N[2] * dir[o + 2]) / flat);
      }
      if (!still && much > 0) {
        const [x, y, z] = [base[o], base[o + 1], base[o + 2]], [d, h] = V(x, y, z, this.top(x, z) - y, smooth(0.62, 0.3, N[1]), cell, this.ends ? [dir[o], dir[o + 1], dir[o + 2]] : N), room = Math.min(far * 0.45 * ease(far), this.free(x, y, z));
        push[id] = clamp(d * fine, -Math.min(this.most[0], room), Math.min(this.most[1], room)) * much;
        dark[id] = h * Math.min(1, room) * much;
      }
      if (!still && this.ledges && W && O && seen > 0.02 && steep > 0) {
        const way = [0, 1, 3].map((e) => v.reduce((s, k, i) => s + (W[k * 4 + e] / 127) * f[i], 0));
        push[id] += clamp(this.ledges(base[o], base[o + 1], base[o + 2], way, [O[v[0] * 2], O[v[0] * 2 + 1]], cell), -far * 0.3, far * 0.3) * steep * seen;
      }
      return id;
    };
    const still = new Set<number>(), mids: [number, number, number, number][] = [];
    for (const [k, m] of edgeCuts) if (m < 1) { still.add(Math.floor(k / n)); still.add(k % n); }
    const used = new Uint8Array(n);
    const idx = new Uint32Array(quads * c * c * 6), edges = new Map<number, Uint32Array>(), grid = new Uint32Array((c + 1) ** 2);
    let w = 0;
    for (let q = 0; q < quads; q++) {
      const v = [I[q * 6], I[q * 6 + 1], I[q * 6 + 2], I[q * 6 + 5]];
      for (const k of v) if (!used[k]) { used[k] = 1; lay(k, [k], [1], still.has(k)); }
      const line = (a: number, b: number): Uint32Array => { // from a to b, both ends with it
        const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * n + hi;
        let e = edges.get(key);
        if (!e) {
          e = new Uint32Array(c + 1);
          e[0] = lo; e[c] = hi;
          const m = edgeCuts.get(key) ?? c;
          for (let i = 1; i < c; i++) e[i] = lay(count++, [lo, hi], [1 - i / c, i / c], m < 1);
          if (m > 0 && m < c) for (let i = 1; i < c; i++) { // straight between the corners that the other side has
            const s = c / m, a0 = Math.floor(i / s) * s, f = (i - a0) / s;
            if (f) { push[e[i]] = NaN; const A = e[a0], C = e[a0 + s]; mids.push([e[i], A, C, f]); }
          }
          edges.set(key, e);
        }
        return a < b ? e : e.slice().reverse();
      };
      const [A, B, C, D] = [line(v[0], v[1]), line(v[1], v[2]), line(v[3], v[2]), line(v[0], v[3])], m = c + 1;
      for (let i = 0; i <= c; i++) { grid[i] = A[i]; grid[c * m + i] = C[i]; grid[i * m] = D[i]; grid[i * m + c] = B[i]; }
      for (let j = 1; j < c; j++) for (let i = 1; i < c; i++) { const x = i / c, y = j / c; grid[j * m + i] = lay(count++, v, [(1 - x) * (1 - y), x * (1 - y), x * y, (1 - x) * y], false); }
      for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const a = grid[j * m + i], b = grid[j * m + i + 1], d = grid[(j + 1) * m + i], e = grid[(j + 1) * m + i + 1]; idx.set([a, b, e, a, e, d], w); w += 6; }
    }
    const rim = new Set<number>();
    for (const [key] of edgeCuts) for (const k of edges.get(key) ?? []) rim.add(k);
    settle(idx, base, push, rim, this.ends ? 0.9 : 2.5);
    for (let k = 0; k < count; k++) if (push[k] === push[k]) for (let e = 0; e < 3; e++) xyz[k * 3 + e] = base[k * 3 + e] + dir[k * 3 + e] * push[k];
    for (const [k, a, b, f] of mids) for (let e = 0; e < 3; e++) xyz[k * 3 + e] = xyz[a * 3 + e] * (1 - f) + xyz[b * 3 + e] * f;
    unfold(idx, base, xyz, dir, push, rim);
    // which way it faces now; and the light falls as the survey said, turned by as much
    const sum = new Float32Array(count * 3), bk = new Int8Array(count * 4), nk = out[rest.findIndex((q) => q.name === 'nk')], paint = out[rest.findIndex((q) => q.name === 'paint')];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3, ux = xyz[b] - xyz[a], uy = xyz[b + 1] - xyz[a + 1], uz = xyz[b + 2] - xyz[a + 2], vx = xyz[d] - xyz[a], vy = xyz[d + 1] - xyz[a + 1], vz = xyz[d + 2] - xyz[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const k of [a, b, d]) { sum[k] += x; sum[k + 1] += y; sum[k + 2] += z; }
    }
    for (let k = 0; k < count; k++) {
      const o = k * 3, l = Math.hypot(sum[o], sum[o + 1], sum[o + 2]) || 1;
      let N = [sum[o] / l, sum[o + 1] / l, sum[o + 2] / l];
      if (rim.has(k) && push[k] === push[k]) N = this.leans(base, dir, k, cell, N);
      const q = k * 4, much = Math.min(1, Math.abs(push[k] || 0) * 4 + 0.6), M = [nk[q], nk[q + 1], nk[q + 2]].map((v, e) => (v / 127) * (1 - much) + N[e] * much), s = Math.hypot(M[0], M[1], M[2]) || 1;
      for (let e = 0; e < 3; e++) { bk[q + e] = Math.round(N[e] * 127); nk[q + e] = Math.round((M[e] / s) * 127); }
      paint[q + 3] *= 1 - 0.6 * Math.min(1, dark[k]);
    }
    const at = xyz.slice(0, count * 3), box = boxOf(at), mid = [0, 1, 2].map((e) => (box[e] + box[e + 3]) * 0.5);
    let far = 0;
    for (let i = 0; i < at.length; i += 3) { const x = mid[0] - at[i], y = mid[1] - at[i + 1], z = mid[2] - at[i + 2]; far = Math.max(far, x * x + y * y + z * z); }
    return { at, idx, box, ball: [...mid, Math.sqrt(far)], rest: [...rest.map((q, m) => ({ ...q, a: out[m].slice(0, count * q.w) as Known['a'] })), { name: 'bk', a: bk, w: 4, norm: true }] };
  }

  /** The normal of a corner on the rim, where only half of what is about it is in this tile: from the wall's own and how the carving changes there. */
  private leans(base: Float32Array, dir: Float32Array, k: number, cell: number, N: number[]): number[] {
    const o = k * 3, x = base[o], y = base[o + 1], z = base[o + 2], top = this.top(x, z), e = cell * 0.8, h = Math.hypot(N[0], N[2]);
    if (this.ends) { // both ways along the wall, as it is moved straight out of it
      const l = Math.hypot(dir[o], dir[o + 1], dir[o + 2]) || 1, D = [dir[o] / l, dir[o + 1] / l, dir[o + 2] / l], g = Math.hypot(D[0], D[2]), T = g > 0.05 ? [-D[2] / g, 0, D[0] / g] : [1, 0, 0], U = [D[1] * T[2] - D[2] * T[1], D[2] * T[0] - D[0] * T[2], D[0] * T[1] - D[1] * T[0]];
      const at = (V: number[], a: number) => this.carve(x + V[0] * a, y + V[1] * a, z + V[2] * a, top - y, 1, cell, D)[0], t = (at(T, e) - at(T, -e)) / (2 * e), u = (at(U, e) - at(U, -e)) / (2 * e);
      const q = D.map((v, i) => v - T[i] * t - U[i] * u), m = Math.hypot(q[0], q[1], q[2]) || 1;
      return q.map((v) => v / m);
    }
    const T = [-dir[o + 2], dir[o]], at = (a: number, b: number) => this.carve(x + T[0] * a, y + b, z + T[1] * a, top - y - b, 1, cell, N)[0];
    const along = (at(e, 0) - at(-e, 0)) / (2 * e), up = (at(0, e) - at(0, -e)) / (2 * e);
    const q = [dir[o] * h - T[0] * along, clamp(N[1], -0.5, 0.9) * 0.5 - up, dir[o + 2] * h - T[1] * along], l = Math.hypot(q[0], q[1], q[2]) || 1;
    return h < 0.3 ? N : q.map((v) => v / l);
  }
}
