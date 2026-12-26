// Where water meets the land beside it in a rough draft. The survey is a meter fine at best and often thirty, and the map draws its banks by hand; laid on
// that ground as it is, a stream or a pool on a slope hung in the air over its lower side. Here the water comes down to its banks, or the bank up to it.
import { turn } from './plot';
import { fill } from './roads-field';

export const quantile = (a: number[], f: number): number => a.sort((p, q) => p - q)[Math.floor((a.length - 1) * f)] ?? 0;

/** A stream on a slope lies in the ground and not on it: evened out over some way it hung in the air wherever its valley bends, and beside every slope that falls away from it.
 *  Here its surface comes down to the lowest ground within two steps, which is the lower of its banks, and is made even again over the length of a step. `f`: the levels, cell by cell. */
export function banked(f: Float32Array, h: Float32Array, n: number, reach: (o: number) => number): void {
  const near = new Uint8Array(n * n), E = 9;
  for (let j = E; j < n - E; j++) for (let i = E; i < n - E; i++) { const R = reach(j * n + i); if (R) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const o = (j + b) * n + i + a; near[o] = Math.max(near[o], R); } }
  const most = new Float32Array(n * n);
  for (let o = 0; o < n * n; o++) {
    const R = near[o];
    if (!R) continue;
    let m = Infinity;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= R * R + 1) m = Math.min(m, h[o + b * n + a] ?? Infinity);
    most[o] = m;
  }
  for (let o = n + 1; o < n * n - n - 1; o++) {
    if (!near[o] || !Number.isFinite(f[o])) continue;
    let s = 0, w = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = o + b * n + a; if (near[q]) { s += most[q]; w++; } }
    f[o] = Math.min(f[o], s / w + 0.05);
  }
}

/** A brook comes down to the lake or the sea it runs into, in a small valley of its own: it ended in the air four meters over Moraine Lake. From a cliff higher than six it falls.
 *  `f`: the brooks' level; `run`: which cells are theirs; `still`: how high the water stands that a cell of a lake or the sea belongs to. */
export function mouths(f: Float32Array, h: Float32Array, n: number, cell: number, run: (o: number) => boolean, still: (o: number) => number): void {
  const most = new Map<number, number>();
  let edge: number[] = [];
  const inside = (o: number): boolean => o >= n && o < n * n - n;
  for (let o = n; o < n * n - n; o++) if (run(o)) for (const k of [1, -1, n, -n]) { const y = still(o + k); if (f[o] > y + 0.1 && f[o] < y + 6 && !((most.get(o) ?? Infinity) <= y)) { if (!most.has(o)) edge.push(o); most.set(o, y + 0.05); } }
  while (edge.length) {
    const next: number[] = [];
    for (const o of edge) { const y = most.get(o)! + cell * 0.2; for (const k of [1, -1, n, -n]) { const q = o + k; if (inside(q) && run(q) && f[q] > y && (most.get(q) ?? Infinity) > y + 0.01) { most.set(q, y); next.push(q); } } }
    edge = next;
  }
  for (const [o, y] of most) f[o] = Math.min(f[o], y);
  // (its sheet reaches a few steps past it, under the banks and out over the lake, and lies as low there: with the old level beside it the last meters stood up like the sides of a tent)
  let rim = [...most.keys()];
  const past = new Set(rim);
  for (let t = 0; t < 6 && rim.length; t++) {
    const next: number[] = [];
    for (const o of rim) for (const k of [1, -1, n, -n]) { const q = o + k; if (inside(q) && !run(q) && !past.has(q)) { past.add(q); f[q] = Math.min(Number.isNaN(f[q]) ? Infinity : f[q], f[o]); next.push(q); } }
    rim = next;
  }
  // (and its banks with it)
  let side = [...most.keys()];
  const bank = new Map<number, number>(side.map((o) => [o, f[o] + 0.1]));
  for (let t = 0; t < 12 && side.length; t++) {
    const next: number[] = [];
    for (const o of side) { const y = bank.get(o)! + cell * 0.6; for (const k of [1, -1, n, -n]) { const q = o + k; if (inside(q) && !run(q) && Number.isNaN(still(q)) && h[q] > y && (bank.get(q) ?? Infinity) > y + 0.01) { bank.set(q, y); next.push(q); } } }
    side = next;
  }
  for (const [o, y] of bank) if (!run(o)) h[o] = Math.min(h[o], y);
}

/** How high a pond or a pool on a slope may stand: a hand's breadth over its lower side, where it hung by the height of a man when the ground in it told its level. But no more than a meter
 *  under most of its rim: where one end of a garden's pool comes to a brink the terrace is built up there (`terraced`), and the pool doesn't lie in a pit. */
export function brim(rings: Float64Array[], h: Float32Array, half: number, n: number): number {
  const c = (2 * half) / n, s: number[] = [], p = rings[0], way = Math.sign(turn(p)), small = Math.abs(turn(p)) < 160; // (a fountain's own stones stand out of the square it is on)
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz);
    if (l < 0.01) continue;
    for (let q = c / 2; q < l; q += c) for (const out of small ? [3, 5] : [1.5, 2.5]) { // (`turn` says on which side of its line the land is)
      const x = Math.floor((p[i] + (dx * q) / l + (dz / l) * out * way + half) / c), z = Math.floor((p[i + 1] + (dz * q) / l - (dx / l) * out * way + half) / c);
      if (x >= 0 && z >= 0 && x < n && z < n) s.push(h[z * n + x]);
    }
  }
  return s.length ? Math.max(quantile(s, 0.04) + 0.25, quantile(s, 0.5) - 1) : Infinity;
}

/** Where the land beside still water lies lower than the water, by the survey's error or a dam nobody mapped, a low bank holds it, which runs out over some meters.
 *  A drop of more than three meters is a real one, and stays. */
export function shored(h: Float32Array, level: Float32Array, n: number, wet: (o: number) => boolean, still: (o: number) => boolean): void {
  let edge: number[] = [];
  const up = new Map<number, number>();
  for (let o = n; o < n * n - n; o++) if (wet(o) && still(o) && (!wet(o - 1) || !wet(o + 1) || !wet(o - n) || !wet(o + n))) { up.set(o, level[o] + 0.45); edge.push(o); }
  for (let t = 0; t < 20 && edge.length; t++) {
    const next: number[] = [];
    for (const o of edge) {
      const y = up.get(o)! - 0.15;
      for (const k of [1, -1, n, -n]) {
        const q = o + k;
        if (q < n || q >= n * n - n || wet(q) || h[q] >= y || h[q] < y - 3.3 || (up.get(q) ?? -Infinity) >= y) continue;
        up.set(q, y); next.push(q);
      }
    }
    edge = next;
  }
  for (const [o, y] of up) if (!wet(o)) h[o] = Math.max(h[o], y);
}

/** Round a swimming pool lies a terrace, built up on its lower side and cut into the hill above it (`dug`); round any other small basin it is built up alone. */
export function terraced(rings: Float64Array[], y: number, h: Float32Array, half: number, n: number, dug = true, wet: (o: number) => boolean = () => false): void {
  const mine: number[] = [], inn = new Set<number>(), cut = new Map<number, number>(), R = 5;
  fill(rings, half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) { mine.push(o); inn.add(o); } });
  for (const o of mine) {
    if (inn.has(o - 1) && inn.has(o + 1) && inn.has(o - n) && inn.has(o + n)) continue;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const q = o + b * n + a, d = Math.hypot(a, b);
      if (d > R || q < 0 || q >= n * n || inn.has(q) || wet(q)) continue;
      const top = y + 0.12 + Math.max(0, d - 2.3) * 0.9;
      if (h[q] > top) { if (dug) cut.set(q, Math.min(Math.max(top, h[q] - 3), cut.get(q) ?? Infinity)); } // (no deeper than a man can reach: a cliff stays one, without a jagged edge)
      else if (d < 2.3 && h[q] < y + 0.12) h[q] = y + 0.12;
    }
  }
  for (const [q, y1] of cut) h[q] = y1;
}
