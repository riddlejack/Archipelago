// The sums of the street search (finder.ts): which photos are most alike, which points of two photos are the same, whether one camera moved and turned could
// have seen both, and which finds lie side by side. The same as locate/ does in Python, for the files locate/browser.py writes.

export interface Known { /** tiles to a degree */ tile: number; /** numbers in a fingerprint */ print: number; /** points kept of a photo, and numbers for the looks of each */ points: number; looks: number; /** photos in one file of points */ together: number; reach: number; photos: number; /** how many photos each tile holds */ tiles: Record<string, number> }
export interface Place { lat: number; lon: number; /** kilometres */ radius: number }
export interface Points { n: number; /** x, y on a long side of 640 */ xy: Float32Array; looks: Float32Array; /** how wide the photo is, by the same measure */ wide?: number }
export interface Find { tile: string; row: number; lat: number; lon: number; alike: number }
export interface Spot { lat: number; lon: number; /** how many points speak for it, beyond what chance gives */ weight: number; members: number[]; spread: number }

const EARTH = 111195, /** metres within which finds are one spot */ ROOM = 60, /** points that agree by chance */ LUCK = 12;
export const metres = (a: number, b: number, c: number, d: number): number => Math.hypot(a - c, (b - d) * Math.cos(((a + c) * Math.PI) / 360)) * EARTH;

/** The tiles that hold photos and reach into one of the circles. */
export function tilesIn(known: Known, places: Place[]): string[] {
  return Object.keys(known.tiles).filter((name) => {
    const [a, b] = name.split('_').map(Number), t = known.tile, in_ = (v: number, low: number): number => Math.max(low / t, Math.min((low + 1) / t, v));
    return places.some((p) => metres(p.lat, p.lon, in_(p.lat, a), in_(p.lon, b)) <= p.radius * 1000);
  });
}

/** The photos of a tile that lie in one of the circles, and how alike each is to the print. */
export function alike(known: Known, tile: string, file: ArrayBuffer, print: Float32Array, places: Place[]): Find[] {
  const size = known.print + 4, n = Math.floor(file.byteLength / size), numbers = new Int8Array(file), where = new DataView(file), [a, b] = tile.split('_').map(Number), out: Find[] = [];
  for (let row = 0; row < n; row++) {
    const at = row * size, lat = (a + where.getUint16(at + known.print, true) / 65536) / known.tile, lon = (b + where.getUint16(at + known.print + 2, true) / 65536) / known.tile;
    if (!places.some((p) => metres(p.lat, p.lon, lat, lon) <= p.radius * 1000)) continue;
    let s = 0;
    for (let i = 0; i < known.print; i++) s += print[i] * numbers[at + i];
    out.push({ tile, row, lat, lon, alike: s / 254 });
  }
  return out;
}

/** One photo's points out of the file it shares with a few others. */
export function pointsOf(known: Known, file: ArrayBuffer, row: number): Points {
  const { points: n, looks: m } = known, at = (row % known.together) * n * (4 + m / 2), xy = Float32Array.from(new Uint16Array(file.slice(at, at + n * 4)), (v) => v / 64), four = new Uint8Array(file, at + n * 4, (n * m) / 2), looks = new Float32Array(n * m);
  for (let i = 0; i < four.length; i++) { looks[2 * i] = ((four[i] << 28) >> 28) / (7 * known.reach); looks[2 * i + 1] = ((four[i] << 24) >> 28) / (7 * known.reach); }
  return { n, xy, looks };
}

/** Points that are each other's nearest: a's number and b's, in turn. */
export function same(a: Points, b: Points, m: number, least = 0.6): Uint16Array {
  const to = new Uint16Array(a.n), how = new Float32Array(a.n).fill(-9), back = new Uint16Array(b.n), best = new Float32Array(b.n).fill(-9), out: number[] = [];
  for (let i = 0; i < a.n; i++) for (let j = 0; j < b.n; j++) {
    let s = 0;
    for (let k = 0, p = i * m, q = j * m; k < m; k++) s += a.looks[p + k] * b.looks[q + k];
    if (s > how[i]) { how[i] = s; to[i] = j; }
    if (s > best[j]) { best[j] = s; back[j] = i; }
  }
  for (let i = 0; i < a.n; i++) if (how[i] > least && back[to[i]] === i) out.push(i, to[i]);
  return Uint16Array.from(out);
}

/** The real roots of a x³ + b x² + c x + d. */
function roots(a: number, b: number, c: number, d: number): number[] {
  if (Math.abs(a) < 1e-12 * (Math.abs(b) + Math.abs(c) + Math.abs(d))) {
    if (Math.abs(b) < 1e-12) return Math.abs(c) < 1e-12 ? [] : [-d / c];
    const q = c * c - 4 * b * d;
    return q < 0 ? [] : [(-c + Math.sqrt(q)) / (2 * b), (-c - Math.sqrt(q)) / (2 * b)];
  }
  const B = b / a / 3, p = c / a / 3 - B * B, q = B * B * B - (B * c) / a / 2 + d / a / 2, D = q * q + p * p * p;
  if (D > 0) { const r = Math.sqrt(D); return [Math.cbrt(-q + r) + Math.cbrt(-q - r) - B]; }
  const r = Math.sqrt(-p), t = Math.acos(Math.max(-1, Math.min(1, r > 0 ? -q / (r * r * r) : 1))) / 3;
  return [0, 1, 2].map((k) => 2 * r * Math.cos(t + (2 * Math.PI * k) / 3) - B);
}
const det = (m: ArrayLike<number>): number => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

/** How many of the pairs one camera moved and turned into the other could explain, within `near` pixels: seven pairs at a time are asked for the geometry between
 *  the two photos (its fundamental matrix), and the answer most others agree with counts. Gives the pairs that do. */
export function agree(a: Points, b: Points, pairs: Uint16Array, near = 2.5, most = 1500): Uint16Array {
  const n = pairs.length / 2;
  if (n < 8) return new Uint16Array(0);
  const p = new Float64Array(n * 4), off = (F: Float64Array, i: number): number => {
    const o = i * 4, X = p[o], Y = p[o + 1], u = p[o + 2], v = p[o + 3], l = F[0] * X + F[1] * Y + F[2], m = F[3] * X + F[4] * Y + F[5], k = F[6] * X + F[7] * Y + F[8], q = F[0] * u + F[3] * v + F[6], r = F[1] * u + F[4] * v + F[7], e = u * l + v * m + k;
    return ((e * e) / (l * l + m * m + q * q + r * r)) * 102400;
  };
  const A = new Float64Array(63), F = new Float64Array(9), U = new Float64Array(9), V = new Float64Array(9), G = new Float64Array(9), pick = new Int32Array(7), t = near * near;
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { p[4 * i + k] = (a.xy[2 * pairs[2 * i] + k] - 320) / 320; p[4 * i + 2 + k] = (b.xy[2 * pairs[2 * i + 1] + k] - 320) / 320; }
  let seed = 7, tries = most, least = Infinity;
  const some = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let turn = 0; turn < tries; turn++) {
    for (let i = 0; i < 7; i++) { do pick[i] = Math.floor(some() * n); while (pick.subarray(0, i).includes(pick[i])); }
    for (let i = 0; i < 7; i++) { const o = pick[i] * 4, x = p[o], y = p[o + 1], u = p[o + 2], v = p[o + 3]; A.set([u * x, u * y, u, v * x, v * y, v, x, y, 1], i * 9); }
    // what the seven rows leave open: two directions, the last two columns once the others are cleared
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    let whole = true;
    for (let i = 0; i < 7 && whole; i++) {
      let r = i, c = i, high = 0;
      for (let y = i; y < 7; y++) for (let x = i; x < 9; x++) { const v = Math.abs(A[y * 9 + x]); if (v > high) { high = v; r = y; c = x; } }
      if (high < 1e-9) { whole = false; break; }
      if (r !== i) for (let x = 0; x < 9; x++) { const v = A[r * 9 + x]; A[r * 9 + x] = A[i * 9 + x]; A[i * 9 + x] = v; }
      if (c !== i) { for (let y = 0; y < 7; y++) { const v = A[y * 9 + c]; A[y * 9 + c] = A[y * 9 + i]; A[y * 9 + i] = v; } const v = order[c]; order[c] = order[i]; order[i] = v; }
      const d = A[i * 9 + i];
      for (let x = i; x < 9; x++) A[i * 9 + x] /= d;
      for (let y = 0; y < 7; y++) if (y !== i) { const k = A[y * 9 + i]; if (k) for (let x = i; x < 9; x++) A[y * 9 + x] -= k * A[i * 9 + x]; }
    }
    if (!whole) continue;
    for (let i = 0; i < 7; i++) { U[order[i]] = -A[i * 9 + 7]; V[order[i]] = -A[i * 9 + 8]; }
    U[order[7]] = 1; U[order[8]] = 0; V[order[7]] = 0; V[order[8]] = 1;
    // of all their mixtures the ones that are flat (rank two)
    const at = (x: number): number => { for (let i = 0; i < 9; i++) F[i] = x * U[i] + V[i]; return det(F); }, d0 = at(0), d1 = at(1), dm = at(-1), a3 = det(U), a2 = (d1 + dm) / 2 - d0, a1 = (d1 - dm) / 2 - a3;
    for (const x of roots(a3, a2, a1, d0)) {
      for (let i = 0; i < 9; i++) F[i] = x * U[i] + V[i];
      let cost = 0, good = 0;
      for (let i = 0; i < n && cost < least; i++) {
        const d = off(F, i);
        if (d < t) { good++; cost += d / t; } else cost++;
      }
      if (cost < least) { least = cost; G.set(F); tries = Math.min(most, Math.max(60, Math.ceil(Math.log(0.001) / Math.log(1 - Math.min(0.999, (good / n) ** 7) + 1e-12)))); }
    }
  }
  return least === Infinity ? new Uint16Array(0) : pairs.filter((_, i) => off(G, i >> 1) < t);
}

/** Which way a photo looks and how long its lens is (by its long side), from the pairs it shares with one whose own are known: far things lie the same way for both.
 *  `loose` is how many degrees they differ in the middle. */
export function facing(a: Points, b: Points, pairs: Uint16Array, bearing: number, focal: number): { bearing: number; focal: number; loose: number } {
  const deg = 180 / Math.PI, n = pairs.length / 2, middle = (v: number[]): number => v.sort((x, y) => x - y)[v.length >> 1], x = Float64Array.from({ length: n }, (_, i) => (a.xy[2 * pairs[2 * i]] - a.wide! / 2) / 640), to = Float64Array.from({ length: n }, (_, i) => Math.atan((b.xy[2 * pairs[2 * i + 1]] - b.wide! / 2) / 640 / focal) * deg);
  let best = { bearing, focal, loose: Infinity }, least = Infinity;
  for (let f = 0.5; f < 6; f *= 1.06) {
    const d = Array.from(to, (v, i) => v - Math.atan(x[i] / f) * deg), m = middle(d.slice()), loose = middle(d.map((v) => Math.abs(v - m))), cost = loose * f; // (a long lens makes everything small)
    if (cost < least) { least = cost; best = { bearing: (bearing + m + 360) % 360, focal: f, loose }; }
  }
  return best;
}

/** Finds side by side made into spots, the best first: no single photo is believed, since many people give theirs the place of what it shows. */
export function spotsOf(finds: Find[], points: number[]): Spot[] {
  let left = points.map((p) => Math.max(0, p - LUCK));
  if (!left.some((v) => v > 0)) left = finds.map((f) => Math.max(0, f.alike) + 1e-6);
  const apart = finds.map((a) => finds.map((b) => metres(a.lat, a.lon, b.lat, b.lon))), out: Spot[] = [];
  while (left.some((v) => v > 0)) {
    const near = apart.map((d) => d.reduce((s, v, i) => s + (v < ROOM ? left[i] : 0), 0)), k = near.indexOf(Math.max(...near)), members = finds.map((_, i) => i).filter((i) => apart[k][i] < ROOM && left[i] > 0), weight = members.reduce((s, i) => s + left[i], 0);
    if (!members.length) break;
    const lat = members.reduce((s, i) => s + finds[i].lat * left[i], 0) / weight, lon = members.reduce((s, i) => s + finds[i].lon * left[i], 0) / weight;
    out.push({ lat, lon, weight, members: members.sort((a, b) => points[b] - points[a]), spread: Math.sqrt(members.reduce((s, i) => s + metres(finds[i].lat, finds[i].lon, lat, lon) ** 2 * left[i], 0) / weight) });
    for (const i of members) left[i] = 0;
  }
  return out;
}
