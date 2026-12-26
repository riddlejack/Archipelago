// THE GROUND UNDER A TOWN. Where no laser flew, the survey is a radar's from orbit, thirty metres to a point, and it saw roofs: a flat city lies in
// swells as high as its houses, and its streets run up and down them. What the lowest points round about say is the ground is taken there
// (photocopy/sources/dem.py `bare` does the same for a surveyed world).
import { told, type Land, type Shape } from './plot';
import { blur } from './raster';
import { fill } from './roads-field';

const N = 512, HALF = 4096, CELL = 16; // on the middle square, two cells of it to one

/** The least (or the most) within `r` cells each way. */
function least(v: Float32Array, r: number, sign: 1 | -1): Float32Array {
  let from = v;
  for (const [a, b] of [[1, N], [N, 1]]) {
    const to = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let m = Infinity; for (let k = Math.max(0, i - r), e = Math.min(N - 1, i + r); k <= e; k++) m = Math.min(m, sign * from[j * b + k * a]); to[j * b + i * a] = sign * m; }
    from = to;
  }
  return from;
}
function soft(v: Float32Array, s: number): Float32Array {
  const r = Math.ceil(2.5 * s), w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * s * s))), all = w.reduce((a, b) => a + b, 0);
  let from = v;
  for (const [a, b] of [[1, N], [N, 1]]) {
    const to = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let m = 0; for (let k = -r; k <= r; k++) m += w[k + r] * from[j * b + Math.min(N - 1, Math.max(0, i + k)) * a]; to[j * b + i * a] = m / all; }
    from = to;
  }
  return from;
}

/** Takes the houses off the two finer squares; `reach` is how far out houses are known. Says by how much, at most. */
export function bare(lands: Land[], houses: Shape[], reach: number): number {
  const at = (v: Float32Array, x: number, z: number): number => {
    const u = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL - 0.5)), w = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL - 0.5)), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, q = j * N + i;
    return (v[q] * (1 - a) + v[q + 1] * a) * (1 - b) + (v[q + N] * (1 - a) + v[q + N + 1] * a) * b;
  };
  // how much of the ground is under roofs
  const roofs = new Float32Array(N * N);
  for (const s of houses) {
    const p = s.p[0];
    if (!p || p.length < 6) continue;
    let area = 0, x = 0, z = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { area += p[j] * p[i + 1] - p[i] * p[j + 1]; x += p[i]; z += p[i + 1]; }
    const i = Math.floor(((2 * x) / p.length + HALF) / CELL), j = Math.floor(((2 * z) / p.length + HALF) / CELL);
    if (i >= 0 && j >= 0 && i < N && j < N) roofs[j * N + i] += Math.abs(area) / 2 / (CELL * CELL);
  }
  const built = soft(roofs, 2.5), { h, n } = lands[1], fine = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = 2 * j * n + 2 * i; fine[j * N + i] = Math.min(h[q], h[q + 1], h[q + n], h[q + n + 1]); }
  // the lowest within seventy metres, let out again so that hills keep their shape, and evened out
  const low = soft(least(least(fine, 4, 1), 4, -1), 3), sure = new Float32Array(N * N);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const q = j * N + i, slope = Math.hypot(low[q + 1] - low[q - 1], low[q + N] - low[q - N]) / (2 * CELL), out = Math.hypot((i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF);
    sure[q] = Math.min(1, Math.max(0, (built[q] - 0.06) / 0.14)) * Math.min(1, Math.max(0, 1.5 - slope / 0.2)) * Math.min(1, Math.max(0, (reach - 40 - out) / 350));
  }
  // (a park amid the houses is a hill of trees to it: what the town closes round on is ground as low as the streets)
  const share = soft(least(least(sure, 7, -1), 7, 1), 1.5);
  let most = 0;
  for (const { h: v, n: m, half, cell } of lands.slice(0, 2)) for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half;
    if (Math.max(Math.abs(x), Math.abs(z)) > reach) continue;
    const w = at(share, x, z), q = j * m + i;
    if (w > 0.01) { const d = (v[q] - at(low, x, z) - 0.3) * w; v[q] -= d; if (d > most) most = d; }
  }
  return most;
}

type Rule = { value?: number; values?: string[]; between?: [number | null, number | null] | null };
/** Of some bridges the survey kept the deck as ground: over the quays of Porto the upper one of the Ponte Luiz I stood as a wall fifty metres high and ten thick, the streets
 *  below ran up and down it, and the lower one ended on top. What falls away steeply on both sides under a bridge is no hill, and the ground goes on there as it
 *  does beside it. Says of how many points. */
export function unspanned(land: Land, ways: Shape[]): number {
  const { h, n, half, cell } = land, FIN = 17, FAR = 26, HIGH = 4, BANK = 5, fall = Math.max(2, 1.5 * cell) /* (and steeper than hills are) */, spans: { p: ArrayLike<number>; a: number; b: number }[] = [], ends = new Map<string, number>();
  const at = (p: ArrayLike<number>, d: number): [number, number, number, number] => {
    let i = 2, long = 0;
    for (; ; i += 2, d -= long) { long = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (d <= long || i + 2 >= p.length) break; }
    const u = (p[i] - p[i - 2]) / (long || 1), v = (p[i + 1] - p[i - 1]) / (long || 1);
    return [p[i - 2] + u * d, p[i - 1] + v * d, u, v];
  };
  const key = (p: ArrayLike<number>, d: number): string => { const [x, z] = at(p, d); return `${Math.round(x)},${Math.round(z)}`; };
  for (const s of ways) {
    if (s.kind !== 2 || (s.props.subtype !== 'road' && s.props.subtype !== 'rail')) continue;
    const over = [...(told<Rule[]>(s.props, s.props.subtype === 'rail' ? 'rail_flags' : 'road_flags') ?? []).filter((f) => f.values?.includes('is_bridge')), ...(told<Rule[]>(s.props, 'level_rules') ?? []).filter((r) => (r.value ?? 0) > 0)];
    if (!over.length) continue;
    for (const p of s.p) {
      let all = 0;
      for (let i = 2; i < p.length; i += 2) all += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const own = new Set(over.map((r) => `${(r.between?.[0] ?? 0) * all} ${(r.between?.[1] ?? 1) * all}`)); // (most are told twice, as a bridge and as a storey)
      for (const q of own) { const [a, b] = q.split(' ').map(Number); if (b - a < 1) continue; spans.push({ p, a, b }); for (const d of [a, b]) ends.set(key(p, d), (ends.get(key(p, d)) ?? 0) + 1); }
    }
  }
  let set = 0;
  for (const { p, a, b } of spans) {
    // (the last steps lie on the abutment, unless another piece of the bridge goes on from there)
    const from = a + (ends.get(key(p, a)) === 1 ? BANK : 0), to = b - (ends.get(key(p, b)) === 1 ? BANK : 0);
    for (let d = from; d <= to; d += Math.max(1, cell * 0.7)) {
      const [x, z, u, v] = at(p, d);
      if (Math.max(Math.abs(x), Math.abs(z)) > half - FAR - 2 * cell) continue;
      const spot = (e: number): number => Math.floor((z + u * e + half) / cell) * n + Math.floor((x - v * e + half) / cell);
      // how high it is beside it, on either hand; where between them the fin stands; and whether it falls away at both its edges
      const side = (e: 1 | -1, m: number, k: number, share: number): number => { const q: number[] = []; for (let g = m; g <= k; g += Math.max(1, cell / 2)) q.push(h[spot(g * e)]); return q.sort((c, w) => c - w)[Math.floor(q.length * share)]; };
      let left = side(-1, FIN - 2, FAR, 0.3), right = side(1, FIN - 2, FAR, 0.3), west = -20, east = 20, top = -Infinity;
      const foot = (e: number): number => left + ((right - left) * (Math.min(east, Math.max(west, e)) - west)) / (east - west);
      for (let e = -4; e <= 4; e++) top = Math.max(top, h[spot(e)] - foot(e));
      if (top < HIGH) continue;
      const edge = (e: 1 | -1): number => { for (let k = 0; k < FIN; k++) if (h[spot(k * e)] - h[spot((k + fall) * e)] > Math.max(0.45 * top, 0.9 * fall)) return k; return -1; };
      const l = edge(-1), r = edge(1), out = Math.max(3, 1.5 * cell);
      if (l < 0 || r < 0) continue;
      left = side(-1, l + out, l + out + 6, 0.5); right = side(1, r + out, r + out + 6, 0.5); west = -l - out; east = r + out;
      for (let e = -FIN; e <= FIN; e += cell / 2) { const q = spot(e), y = foot(e); if (h[q] > y + 0.25 * top) { h[q] = y; set++; } }
    }
  }
  return set;
}

/** Where a laser flew, what it could not see is the ground under a house: there the survey runs straight from one side to the other, and that guess begins a
 *  step or two before the wall. With a park lower down behind the houses their pavement tips over toward the doors. So the last steps up to a wall, and the
 *  first under it, lie as the ground does a few steps out. Gives back how many square metres were set right. */
export function doorsteps(land: Land, houses: Shape[]): number {
  const { h, n, half, cell } = land, NEAR = 2.6, by = new Uint8Array(n * n); // (whether a house stands that near, or over it)
  const rows = Array.from({ length: Math.floor(NEAR / cell) + 1 }, (_, k) => Math.floor(Math.sqrt(NEAR * NEAR - (k * cell) ** 2) / cell));
  for (const s of houses) if (s.kind === 3) fill(s.p, half, n, (j, a, b) => { for (let k = 1 - rows.length; k < rows.length; k++) if (j + k >= 0 && j + k < n) { const w = rows[Math.abs(k)], r = (j + k) * n; by.fill(1, r + Math.max(0, a - w), r + Math.min(n - 1, b + w) + 1); } });
  const sure = new Float32Array(n * n), sum = new Float32Array(n * n);
  for (let o = 0; o < n * n; o++) if (!by[o]) { sure[o] = 1; sum[o] = h[o]; }
  blur(sure, n, 2); blur(sum, n, 2);
  let set = 0;
  for (let o = 0; o < n * n; o++) {
    if (!by[o] || sure[o] < 0.02) continue;
    const y = sum[o] / sure[o], d = y - h[o];
    // (a wall that holds back a slope is no guess)
    if (Math.abs(d) < 0.12 || Math.abs(d) > 2.5) continue;
    h[o] = y; set++;
  }
  return set;
}
