// A wall's big forms as true shape. The survey looked down on it and saw little of what stands out from a face, so the broadest step of the
// rock (grain.ts) is worked out here once for every corner, and moves it: outlines break up, and shoulders throw shadows on what is beside them.
// Outward only, or the land behind would show. What a photograph or a scan has shown stays where it was measured.
// Worked out aside (aside.ts) for cliffs.ts.
import { faces, type CliffTile } from './cliff-sums';
import { DataUtils } from './three-sums';

/** How wide a patch of a rock without beds is, in squares. */
export const PATCH = 0.8;
/** and how long a piece of a band is, of one with beds */
export const PIECE = 0.9;
/** How far the edges between a layered rock's pieces wander, up and along, as shares of a piece. */
export const SWAY = [1.6, 1.4];

/** The broadest step as numbers: its heights, 0 to 1, and how it is laid (see `sides` and `bays` in grain.ts, which this must follow). */
export interface Broad { heights: Float32Array; /** those of the kind's other square */ other: Float32Array; side: number; metres: number; depth: number; turns: boolean; ways: number; lie?: readonly [number, number, number] }

const HOPS = 12; // corners from an open edge that still feel it
const SLANT = 0.6; // how far it may stand out for each metre from there
const SPREAD = 0.7; // how much further apart two corners may come for each metre between them, by looking different ways
const THORN = 0.5; // how far one may stand out of those round it, for each metre to them: the corner of a block has 0.58
const ROUNDS = 5, RISE = 0.45; // how often corners are eased against each other, and how much further out one may stand for each metre to the next
/** The share of that it is given at so many metres from the edge: right under a brink a push outward goes nowhere but into the air, and whoever stands on top sees its back, a pale sail over the turf. */
export const ease = (far: number) => smooth(0, 5, far);

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x: number) => x - Math.floor(x);

/** Numbers the corners that tiles share. Each tile rounds its corners in its own way, a fraction of a millimetre apart, so one that lies near the edge
 *  between two names is looked for under both: else the two sides of a seam part. */
export function namer(): { of(x: number, y: number, z: number): number; count(): number } {
  // centimetres along x and z in twenty bits each, and thirteen of height: two corners eighty metres apart on one plumb line are never both on a rim
  let size = 1 << 16, keys = new Float64Array(size), ids = new Int32Array(size).fill(-1), count = 0; // (a Map of a cliff's half million numbers took a second)
  const slot = (key: number): number => { let o = (Math.imul(key % 4294967296, 2654435761) ^ Math.imul(key / 4294967296, 1597334677)) >>> 8 & (size - 1); while (ids[o] >= 0 && keys[o] !== key) o = (o + 1) & (size - 1); return o; };
  const grow = () => { const k = keys, v = ids; size *= 4; keys = new Float64Array(size); ids = new Int32Array(size).fill(-1); for (let i = 0; i < v.length; i++) if (v[i] >= 0) { const o = slot(k[i]); keys[o] = k[i]; ids[o] = v[i]; } };
  const name = (i: number, j: number, k: number) => ((i + 524288) * 1048576 + k + 524288) * 8192 + (j & 8191);
  const near = (r: number) => { const d = r - Math.round(r); return Math.abs(d) > 0.4 ? Math.sign(d) : 0; };
  return {
    of(x, y, z) {
      x *= 100; y *= 100; z *= 100;
      const i = Math.round(x), j = Math.round(y), k = Math.round(z), a = near(x), b = near(y), c = near(z);
      for (let n = 0; n < 8; n++) {
        if ((n & 1 && !a) || (n & 2 && !b) || (n & 4 && !c)) continue;
        const got = ids[slot(name(n & 1 ? i + a : i, n & 2 ? j + b : j, n & 4 ? k + c : k))];
        if (got >= 0) return got;
      }
      if (count * 2 > size) grow();
      const key = name(i, j, k), o = slot(key);
      keys[o] = key; ids[o] = count;
      return count++;
    },
    count: () => count,
  };
}

/** `chaos` in grain.ts. */
function chaos(i: number, j: number): [number, number, number] {
  let a = fract(i * 0.1031), b = fract(j * 0.103), c = fract(i * 0.0973);
  const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  a += d; b += d; c += d;
  return [fract((a + b) * c), fract((a + c) * b), fract((b + c) * a)];
}

type Read = (u: number, v: number) => number;
/** A square that repeats, read between its points. */
function reader(d: Float32Array, n: number): Read {
  return (u, v) => {
    const x = fract(u) * n - 0.5, y = fract(v) * n - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const i0 = (i + n) % n, i1 = (i + 1) % n, j0 = ((j + n) % n) * n, j1 = ((j + 1) % n) * n;
    return (d[j0 + i0] * (1 - a) + d[j0 + i1] * a) * (1 - b) + (d[j1 + i0] * (1 - a) + d[j1 + i1] * a) * b;
  };
}

function halve(d: Float32Array, n: number): Float32Array {
  const m = n >> 1, out = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out[j * m + i] = (d[2 * j * n + 2 * i] + d[2 * j * n + 2 * i + 1] + d[(2 * j + 1) * n + 2 * i] + d[(2 * j + 1) * n + 2 * i + 1]) / 4;
  return out;
}

/** The noise of noise.ts, `n` a side in half floats, read three ways. */
function greys(d: Uint16Array, n: number): { wave: Read; billow: Read; rag: Read } {
  const one = (c: number) => Float32Array.from({ length: n * n }, (_, k) => DataUtils.fromHalfFloat(d[k * 4 + c]));
  return { wave: reader(one(0), n), billow: reader(one(1), n), rag: reader(halve(one(2), n), n >> 1) };
}

/** How high the step stands at a point that faces `n`, 0 to 1, read from squares `level` times halved. */
function stands(b: Broad, { wave, billow, rag }: ReturnType<typeof greys>): (x: number, y: number, z: number, nx: number, ny: number, nz: number, level: number) => number {
  const finer = (h: Float32Array) => { const at: Read[] = []; for (let d = h, n = b.side; n >= 2; d = halve(d, n), n >>= 1) at.push(reader(d, n)); return at; };
  const at = finer(b.heights), two = b.other === b.heights ? at : finer(b.other);
  const L = b.turns ? undefined : b.lie, M = b.metres;
  const face = (x: number, y: number, z: number, T: number[], B: number[], over: number, h: Read, h2: Read) => {
    if (L) {
      const p = L[0] * T[0] + L[1] * T[1] + L[2] * T[2], q = L[0] * B[0] + L[1] * B[1] + L[2] * B[2], long = Math.hypot(p, q), k = smooth(0.02, 0.08, long), e = Math.max(long, 0.02);
      let u = (p / e) * k, v = (q / e) * k + 1 - k;
      const s = Math.hypot(u, v) || 1;
      u /= s; v /= s;
      [T, B] = [T.map((t, i) => t * v - B[i] * u), T.map((t, i) => t * u + B[i] * v)];
    }
    const U = x * T[0] + y * T[1] + z * T[2] + over, V = -(x * B[0] + y * B[1] + z * B[2]);
    const u = U / M, v = V / M;
    if (b.turns) {
      const X = u / PATCH + (wave(u / 5.2, v / 5.2) - 0.5) * 1.6, Y = v / PATCH + (billow(u / 5.2, v / 5.2) - 0.5) * 1.6, I = Math.floor(X), J = Math.floor(Y);
      let d1 = 9, d2 = 9, i1 = 0, j1 = 0, i2 = 0, j2 = 0;
      for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) {
        const [p, q] = chaos(i, j), d = Math.hypot(i + p * 0.7 + 0.15 - X, j + q * 0.7 + 0.15 - Y);
        if (d < d1) { d2 = d1; i2 = i1; j2 = j1; d1 = d; i1 = i; j1 = j; } else if (d < d2) { d2 = d; i2 = i; j2 = j; }
      }
      const patch = (i: number, j: number) => { const [p, q, r] = chaos(i + 71.5, j + 71.5); return (fract(r * 7) >= 0.5 ? h2 : h)(u * (r >= 0.5 ? 1 : -1) + p, v * (r >= 0.5 ? 1 : -1) + q); };
      const t = (1 - smooth(0, 0.09, d2 - d1)) * 0.5;
      return t > 0 ? patch(i1, j1) * (1 - t) + patch(i2, j2) * t : patch(i1, j1);
    }
    const q = v / 0.83 + wave(u / 9, v / 5.2) * SWAY[0], i = Math.floor(q), f = q - i, shift = billow(u / 9, v / 5.2) * SWAY[1], r = (k: number) => u / PIECE + shift + k * 0.381966;
    const X = r(i), j = Math.floor(X), g = X - j, up = Math.min(f, 1 - f) * 0.83, along = Math.min(g, 1 - g) * PIECE;
    const piece = (k: number, l: number) => { const [p] = chaos(k, l), two = l + (chaos(k, 7.5)[2] >= 0.5 ? 1 : 0); return (two & 1 ? h2 : h)(u + p, v + fract(k * 0.56984)); };
    const t = (1 - smooth(0, 0.05, Math.min(up, along))) * 0.5;
    if (t <= 0) return piece(i, j);
    const k = i + (f >= 0.5 ? 1 : -1);
    return piece(i, j) * (1 - t) + (up > along ? piece(i, j + (g >= 0.5 ? 1 : -1)) : piece(k, Math.floor(r(k)))) * t;
  };
  return (x, y, z, nx, ny, nz, level) => {
    const h = at[Math.min(level, at.length - 1)], h2 = two[Math.min(level, at.length - 1)], r = rag((x + y * 0.6) / 7.3, (z - y * 0.8) / 7.3) - 0.5, top = smooth(0.66, 0.72, Math.abs(ny) + r * 0.25);
    let s = 0;
    if (top < 1) {
      const f = fract(Math.atan2(nz, nx + 1e-5) / Math.PI + 1.5) * b.ways + r * 0.5, k = Math.floor(f), t = smooth(0.46, 0.54, f - k);
      for (const i of [0, 1]) {
        const w = i ? t : 1 - t;
        if (w <= 0) continue;
        const m = (((k + i) % b.ways) + b.ways) % b.ways, a = (m * Math.PI) / b.ways;
        s += w * (1 - top) * face(x, y, z, [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], m * 17.3, h, h2);
      }
    }
    return top > 0 ? s + top * face(x, y, z, [1, 0, 0], [0, 0, -1], 0, h, h2) : s;
  };
}

export interface BulgeAsk {
  tiles: CliffTile[]; broad: Broad;
  /** the noise's half floats, `side` a side */
  noise: { data: Uint16Array; side: number };
  /** the corners of the falls of water, eight numbers each */
  falls: ArrayBuffer | null;
  /** the middle of narrow clefts, x and z in turn (see `room`) */
  tight?: readonly number[];
  /** what `standing` said of each tile, if it was asked beforehand */
  stand?: Float64Array[];
}

/** How finely the squares are read for a mesh with corners so far apart, and how far that is. */
function spacing(P: Float32Array, I: Uint32Array, b: Broad): { long: number; level: number } {
  let long = 0;
  const m = Math.min(I.length / 6, 400), by = Math.floor(I.length / 6 / m) * 6;
  for (let i = 0; i < m; i++) { const p = I[i * by] * 3, q = I[i * by + 1] * 3; long += Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]) / m; }
  return { long, level: Math.max(0, Math.round(Math.log2((long * b.side) / b.metres))) };
}
/** How upright a wall has to be to stand out. */
const upright = (ny: number): number => smooth(0.74, 0.44, ny);

/** How high the rock's great step stands at every corner of some tiles, which is most of the work of `bulge` and can be shared out: no corner asks what is beside it. */
export function standing({ tiles, broad, noise }: { tiles: Pick<CliffTile, 'xyz' | 'gk' | 'idx'>[]; broad: Broad; noise: BulgeAsk['noise'] }): Float64Array[] {
  const high = stands(broad, greys(noise.data, noise.side));
  return tiles.map(({ xyz: P, gk, idx }) => {
    const n = P.length / 3, G = gk!, { level } = spacing(P, idx, broad), out = new Float64Array(n);
    for (let k = 0; k < n; k++) { const ny = G[k * 4 + 1] / 127; if (upright(ny) > 0) out[k] = high(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], G[k * 4] / 127, ny, G[k * 4 + 2] / 127, level); }
    return out;
  });
}

/** Where the skin of a coarse wall ends it goes under: the ground beside it is drawn in steps as wide, and a corner of the one may stand clear of the other. */
function tuck({ xyz: P, gk, idx: I, far }: CliffTile & { far: Float32Array }): void {
  const deep = new Float32Array(far.length);
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = I[i + e] * 3, b = I[i + ((e + 1) % 3)] * 3, d = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    deep[a / 3] = Math.max(deep[a / 3], d); deep[b / 3] = Math.max(deep[b / 3], d);
  }
  for (let k = 0; k < far.length; k++) if (far[k] === 0 && deep[k] > 1.5) {
    const d = Math.min(deep[k] - 1.5, 5) * 0.45;
    for (let a = 0; a < 3; a++) P[k * 3 + a] -= (gk![k * 4 + a] / 127) * d;
    P[k * 3 + 1] -= d * 0.6;
  }
}

/** One corner that stands out of all round it is a thorn, and beside the eye it is a yard long. It is taken back until it is no sharper than the corner of a block. Those on a tile's rim are told what
 *  the tiles next door have beside them too, and move there as they do here; and where the rock ends its edge is a line with teeth otherwise, as wide as the survey's metre. */
function blunt(all: { P: Float32Array; I: Uint32Array; who: Int32Array; out: Float32Array; g: CliffTile }[], names: number): void {
  const rim = new Float32Array(names * 5), most = Math.max(0, ...all.map((t) => t.who.length)), sum = new Float32Array(most * 5);
  const back = (P: Float32Array, G: Int8Array, out: Float32Array, k: number, q: Float32Array, o: number, edge: boolean) => {
    const m = q[o + 4];
    if (!m) return;
    const x = q[o] / m, y = q[o + 1] / m, z = q[o + 2] / m, high = Math.sqrt(x * x + y * y + z * z), over = high - THORN * (q[o + 3] / m);
    if (over <= 0 || (x * G[k * 4] + y * G[k * 4 + 1] + z * G[k * 4 + 2]) / 127 >= (edge ? 0.6 * high : 0)) return; // (a pit is none)
    P[k * 3] += (x * over) / high; P[k * 3 + 1] += (y * over) / high; P[k * 3 + 2] += (z * over) / high;
    out[k] = Math.max(0, out[k] - over);
  };
  for (let turn = 0; turn < 4; turn++) {
    rim.fill(0);
    for (const { P, I, who, out, g } of all) {
      const n = who.length;
      sum.fill(0, 0, n * 5);
      for (let i = 0; i < I.length; i += 6) for (let e = 0; e < 4; e++) {
        const p = I[i + (e === 3 ? 5 : e)], q = I[i + (e === 2 ? 5 : e === 3 ? 0 : e + 1)], x = P[q * 3] - P[p * 3], y = P[q * 3 + 1] - P[p * 3 + 1], z = P[q * 3 + 2] - P[p * 3 + 2], d = Math.sqrt(x * x + y * y + z * z);
        sum[p * 5] += x; sum[p * 5 + 1] += y; sum[p * 5 + 2] += z; sum[p * 5 + 3] += d; sum[p * 5 + 4]++;
        sum[q * 5] -= x; sum[q * 5 + 1] -= y; sum[q * 5 + 2] -= z; sum[q * 5 + 3] += d; sum[q * 5 + 4]++;
      }
      for (let k = 0; k < n; k++) if (who[k] >= 0) for (let a = 0; a < 5; a++) rim[who[k] * 5 + a] += sum[k * 5 + a]; else back(P, g.gk!, out, k, sum, k * 5, false);
    }
    for (const { P, who, out, g } of all) for (let k = 0; k < who.length; k++) if (who[k] >= 0) back(P, g.gk!, out, k, rim, who[k] * 5, true);
  }
}

/** How far a wall may stand out at a place, metres: nothing where water falls down it, or at the photographer's elbow, and little in a cleft whose width was told, or its walls close over what one came to see through it. */
export function room(falls: Float32Array | null, tight: readonly number[] = [], least = 0.3, within = 6): (x: number, y: number, z: number) => number {
  const off = new URLSearchParams(location.search).get('bulge') === '0', wet = new Set<number>(), key = (x: number, z: number) => Math.round(x / 3) * 65536 + Math.round(z / 3);
  if (falls) for (let i = 0; i < falls.length; i += 8) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) wet.add(key(falls[i] + a * 3, falls[i + 2] + b * 3));
  let lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (let i = 0; i < tight.length; i += 2) { lo = [Math.min(lo[0], tight[i] - 14), Math.min(lo[1], tight[i + 1] - 14)]; hi = [Math.max(hi[0], tight[i] + 14), Math.max(hi[1], tight[i + 1] + 14)]; }
  const cleft = (x: number, z: number) => {
    if (x < lo[0] || z < lo[1] || x > hi[0] || z > hi[1]) return Infinity;
    let d = 1e9;
    for (let i = 0; i < tight.length; i += 2) d = Math.min(d, Math.hypot(x - tight[i], z - tight[i + 1]));
    return least + Math.max(0, d - within) * 0.4;
  };
  return (x, _y, z) => (off || wet.has(key(x, z)) ? 0 : Math.min(Math.max(0, Math.hypot(x, z) - 9) * 0.4, cleft(x, z)));
}

/** Moves every corner of a cliff's mesh out by the rock's big forms, along the way the mesh faces (`gk`), and gives the tiles back, each with
 *  how many metres that was in `big`, the way it faces since in `bk`, and how far it is from where the rock ends in `far`, as long as that is near. */
export function bulge({ tiles, broad: b, noise, falls, tight, stand }: BulgeAsk): (CliffTile & { big: Float32Array; bk: Int8Array; far: Float32Array })[] {
  const free = room(falls && new Float32Array(falls), tight);
  const heights = stand ?? standing({ tiles, broad: b, noise }), sorted = Float32Array.from([...b.heights, ...b.other]).sort(), foot = sorted[Math.floor(sorted.length * 0.1)];
  // corners on the rim of a tile are its neighbours' too: they get a number of their own
  const names = namer(), all = tiles.map((g) => {
    const P = g.xyz, I = g.idx, n = P.length / 3, uses = new Uint8Array(n), who = new Int32Array(n).fill(-1);
    for (let i = 0; i < I.length; i += 6) for (const k of [I[i], I[i + 1], I[i + 2], I[i + 5]]) uses[k]++;
    for (let k = 0; k < n; k++) if (uses[k] < 4) {
      who[k] = names.of(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
    }
    return { g, P, I, n, who, far: new Float32Array(n).fill(1e9), out: new Float32Array(n) };
  });
  // an edge that only one square has is where the rock ends: there it stays on the ground it stands on
  const S = names.count(), seams: number[] = [], shared = new Float32Array(S).fill(1e9);
  /** the four corners of the square that begins at `i`, by number */
  const ROUND = [0, 1, 2, 5, 0];
  for (const { I, who } of all) for (let i = 0; i < I.length; i += 6) {
    for (let e = 0; e < 4; e++) {
      const p = who[I[i + ROUND[e]]], q = who[I[i + ROUND[e + 1]]];
      if (p >= 0 && q >= 0) seams.push(Math.min(p, q) * S + Math.max(p, q));
    }
  }
  const edges = Float64Array.from(seams).sort();
  for (let i = 0; i < edges.length; i++) { const k = edges[i]; if (k !== edges[i - 1] && k !== edges[i + 1]) shared[Math.floor(k / S)] = shared[k % S] = 0; }
  const enough = Math.max((b.depth * 0.8) / SLANT, 6); // from here on an edge no longer holds anything back, here or in hew.ts
  // (a tile that nothing has moved in since it was last gone through is not gone through again: most lie far from every edge)
  const stirs = new Uint8Array(all.length).fill(1);
  for (let hop = 0; hop < HOPS; hop++) {
    for (const [t, { P, I, who, far }] of all.entries()) {
      let stir = stirs[t];
      for (let k = 0; k < far.length; k++) if (who[k] >= 0 && shared[who[k]] < far[k]) { far[k] = shared[who[k]]; stir = 1; }
      if (!stir) continue;
      stirs[t] = 0;
      for (let i = 0; i < I.length; i += 6) {
        for (let e = 0; e < 4; e++) {
          const p = I[i + ROUND[e]], q = I[i + ROUND[e + 1]];
          if (far[p] > enough && far[q] > enough) continue;
          const x = P[p * 3] - P[q * 3], y = P[p * 3 + 1] - P[q * 3 + 1], z = P[p * 3 + 2] - P[q * 3 + 2], d = Math.sqrt(x * x + y * y + z * z);
          if (far[q] + d < far[p]) { const was = far[p]; far[p] = far[q] + d; if (far[p] < was) stirs[t] = 1; }
          if (far[p] + d < far[q]) { const was = far[q]; far[q] = far[p] + d; if (far[q] < was) stirs[t] = 1; }
        }
      }
      for (let k = 0; k < far.length; k++) if (who[k] >= 0) shared[who[k]] = Math.min(shared[who[k]], far[k]);
    }
  }
  shared.fill(1e9);
  for (const [t, { g, P, I, n, who, far, out }] of all.entries()) {
    const { long } = spacing(P, I, b), high = heights[t], G = g.gk!, W = g.wk;
    // near a lip nothing is pushed out, for there it would go up as well: teeth along a brink
    let lip = new Float32Array(n);
    for (let k = 0; k < n; k++) lip[k] = G[k * 4 + 1] / 127;
    const hops = Math.min(8, Math.max(2, Math.round(2.5 / long))), less = hops > 2 ? 0.3 / hops : 0; // two and a half metres of it, however fine the mesh
    for (let hop = 0; hop < hops; hop++) {
      const next = lip.slice();
      for (let i = 0; i < I.length; i += 6) { const top = Math.max(lip[I[i]], lip[I[i + 1]], lip[I[i + 2]], lip[I[i + 5]]) - less; for (let e = 0; e < 4; e++) { const k = I[i + ROUND[e]]; if (top > next[k]) next[k] = top; } }
      lip = next;
    }
    for (let k = 0; k < n; k++) {
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], ny = G[k * 4 + 1] / 127;
      // ledges stay level: things stand on them; and rock that leans back is worn, or looking along it one sees nothing but edges. A photographed face is where it is
      const much = upright(ny) * smooth(0.95, 0.65, lip[k]) * (W ? 1 - Math.max(0, W[k * 4 + 2] / 127) : 1), room = Math.min(far[k] * SLANT * ease(far[k]), free(x, y, z));
      if (much <= 0 || room <= 0) continue;
      out[k] = Math.min(Math.max(0, high[k] - foot) * b.depth * 0.8 * much, room);
    }
    // Round the edge of a ledge the corners look away from each other: pushed out two metres where they lie a foot apart, they drew it out into a spike over the abyss
    for (let i = 0; i < I.length; i += 6) {
      for (let e = 0; e < 4; e++) {
        const p = I[i + ROUND[e]], q = I[i + ROUND[e + 1]], a = Math.max(out[p], out[q]);
        if (a <= 0) continue;
        const turn = Math.hypot(G[p * 4] - G[q * 4], G[p * 4 + 1] - G[q * 4 + 1], G[p * 4 + 2] - G[q * 4 + 2]) / 127, most = (SPREAD * Math.hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2])) / Math.max(turn, 0.02);
        if (out[p] > most) out[p] = most;
        if (out[q] > most) out[q] = most;
      }
    }
    for (let k = 0; k < n; k++) if (who[k] >= 0) shared[who[k]] = Math.min(shared[who[k]], out[k]);
  }
  // No corner stands out much further than the next one: where the slots and edges of the great step came through as walls of their own, the finer rock laid on them
  // was bent round corners sharper than it could follow, and stood there as torn flakes
  stirs.fill(1);
  for (let hop = 0; hop < ROUNDS; hop++) {
    for (const [t, { P, I, who, out, n }] of all.entries()) {
      let stir = stirs[t];
      for (let k = 0; k < n; k++) if (who[k] >= 0 && out[k] !== shared[who[k]]) { out[k] = shared[who[k]]; stir = 1; }
      if (!stir) continue;
      stirs[t] = 0;
      for (let i = 0; i < I.length; i += 6) {
        for (let e = 0; e < 4; e++) {
          const p = I[i + ROUND[e]], q = I[i + ROUND[e + 1]];
          if (out[p] === out[q]) continue;
          const most = RISE * Math.hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2]);
          if (out[q] + most < out[p]) { const was = out[p]; out[p] = out[q] + most; if (out[p] < was) stirs[t] = 1; }
          if (out[p] + most < out[q]) { const was = out[q]; out[q] = out[p] + most; if (out[q] < was) stirs[t] = 1; }
        }
      }
      for (let k = 0; k < n; k++) if (who[k] >= 0) shared[who[k]] = Math.min(shared[who[k]], out[k]);
    }
  }
  for (const { g, P, n, who, out } of all) {
    const G = g.gk!;
    for (let k = 0; k < n; k++) {
      if (who[k] >= 0) out[k] = shared[who[k]];
      for (let a = 0; a < 3; a++) P[k * 3 + a] += (G[k * 4 + a] / 127) * out[k];
    }
  }
  blunt(all, S);
  const done = all.map(({ g, far, out }) => ({ ...g, big: out, far }));
  done.forEach(tuck);
  const now = faces(done, null);
  return done.map((g, i) => ({ ...g, bk: now[i] }));
}
