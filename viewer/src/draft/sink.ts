// WATER AND STREETS. The water is laid first, for the quays and bridges ask how high it stands. Then the streets and paths are laid level, and take away the ground a
// pool or a brook lay in, or fill it up: a pool in Sydney hung a man's height over the walk beside it, and a brook crossed a street in the air. So when they lie, the
// water is asked once more: a brook goes under a street in a pipe and lies no higher than its banks as they are now, and a pool comes down to the walk beside it.
import { banked, quantile, terraced } from './brims';
import type { Land } from './plot';
import { fill } from './roads-field';
import type { Line } from './roads-net';

/** A water as the draft knows it: its outlines in the near square, how high it stands, and for a brook how many steps from its middle its banks are. */
export interface Lying { p: Float64Array[]; runs: boolean; pool: boolean; area: number; level: number; thin: number }
/** By how much each cell's water came down, and how high it stood before (NaN where there is none). */
export interface Sunk { down: Float32Array; stood: Float32Array }

/** `was`: the ground as the water left it; `trod`: the cells somebody drives or walks on; `level`: how high the water stands. Changes the ground, and says what is to come down. */
export function sink(bodies: Lying[], land: Land, was: Float32Array, wet: Uint8Array, level: Float32Array, trod: Uint8Array): Sunk | null {
  const { h, n, half } = land, stood = level.map((y, o) => (wet[o] ? y : NaN)), of = new Int32Array(n * n).fill(-1), down = new Float32Array(n * n);
  const mine = bodies.map(({ p }, k) => { const cells: number[] = []; fill(p, half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) if (wet[o]) { cells.push(o); of[o] = k; } }); return cells; });
  let some = false;
  const lower = (o: number, d: number): void => {
    if (!(d > 0.03)) return;
    down[o] = d; some = true;
    if (!trod[o]) h[o] = Math.min(h[o], was[o] - d); // (as deep as it was)
  };
  // ---- brooks
  if (bodies.some((b) => b.runs)) {
    const f = stood.slice(), bank = new Float32Array(n * n);
    for (let o = 0; o < n * n; o++) bank[o] = trod[o] && of[o] >= 0 ? h[o] - 0.35 : wet[o] ? Infinity : h[o];
    banked(f, bank, n, (o) => (of[o] >= 0 && bodies[of[o]].runs && bodies[of[o]].thin < 99 ? bodies[of[o]].thin : 0));
    for (let o = 0; o < n * n; o++) if (of[o] >= 0 && bodies[of[o]].runs && bodies[of[o]].thin < 99 && Number.isFinite(f[o])) lower(o, stood[o] - f[o]);
  }
  // ---- pools and ponds
  bodies.forEach((b, k) => {
    if (b.runs || !(b.pool || b.area < 3000) || !mine[k].length) return;
    const rim = new Set<number>();
    for (const o of mine[k]) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const q = o + v * n + u; if (q >= 0 && q < n * n && of[q] !== k) rim.add(q); }
    const all: number[] = [], least: number[] = [], top = stood[mine[k][0]];
    for (const q of rim) { all.push(h[q]); if ((trod[q] || h[q] < was[q] - 0.15) && !wet[q] && h[q] < top) least.push(h[q]); }
    // (a street far below it has a wall there: the pool does not follow it down)
    const to = Math.max(Math.min(least.length ? quantile(least, 0.1) - 0.06 : top, top), Math.min(top, quantile(all, 0.5)) - 1.2);
    for (const o of mine[k]) if (of[o] === k) lower(o, stood[o] - to);
    terraced(b.p, Math.min(top, to), h, half, n, false, (o) => wet[o] === 1 || trod[o] === 1);
  });
  return some ? { down, stood } : null;
}

/** The sheet follows, wherever in the near square its water came down (`pos`: its points; `who`: whose they are; `level`: how high each still water stands). */
export function follow(pos: Float32Array, who: ArrayLike<number>, bodies: { level: number | null }[], { down, stood }: Sunk, n: number, half: number): void {
  const c = (2 * half) / n, told = new Map<number, number>();
  for (let v = 0; v < who.length; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], i = Math.floor((x + half) / c), j = Math.floor((z + half) / c);
    if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
    let s = 0, w = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const o = (j + b) * n + i + a; if (Math.abs(stood[o] - y) < 0.7) { s += down[o]; w++; } }
    if (!w || !s) continue;
    pos[v * 3 + 1] = y - s / w;
    told.set(who[v], Math.max(told.get(who[v]) ?? 0, s / w));
  }
  for (const [k, d] of told) if (bodies[k]?.level != null) bodies[k].level = +(bodies[k].level! - d).toFixed(2);
}

/** The cells within reach of these lines, each half as broad as it says. */
export function underfoot(ways: { half: number; line: Line }[], half: number, n: number): Uint8Array {
  const on = new Uint8Array(n * n), c = (2 * half) / n;
  for (const { line, half: broad } of ways) for (let s = 0; s <= line.length; s += c * 0.7) {
    const [x, z] = line.at(s), r = broad + 0.2, i0 = Math.max(0, Math.ceil((x - r + half) / c - 0.5)), i1 = Math.min(n - 1, Math.floor((x + r + half) / c - 0.5)), j0 = Math.max(0, Math.ceil((z - r + half) / c - 0.5)), j1 = Math.min(n - 1, Math.floor((z + r + half) / c - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (((i + 0.5) * c - half - x) ** 2 + ((j + 0.5) * c - half - z) ** 2 < r * r) on[j * n + i] = 1;
  }
  return on;
}
