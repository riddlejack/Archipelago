// Rock far off, drawn with fewer corners (Cliffs.update). A tile of cliff has a corner every metre or two, however far away it stands: a canyon's walls were
// two million triangles for two hundred thousand pixels, and on a weak card that cost more than all of their colour.
import { OUT } from './cliff-sums';


export interface CoarserAsk { tiles: { xyz: Float32Array; nk: Int8Array; rgba: Uint8Array; idx: Uint32Array }[] }
/** all steps one behind the other, and where each begins; a step that saves nothing begins where the next does */
export interface Coarser { idx: Uint32Array; from: number[] }

const NORMAL = 0.35, PAINT = 0.9; // what a corner turned by a right angle, and one painted black for white, count beside one that is out of its place by as much as may be

/** Fewer triangles over the same corners, none out by more than `out` metres (in the mean of the faces that a corner has swallowed) and the rim untouched: corner after corner moves on to its neighbour,
 *  those first that lose the least (Garland and Heckbert). Plain sums and no WebAssembly, which a page that is one file may not run. */
export function simplify(idx: Uint32Array, xyz: Float32Array, nk: Int8Array, rgba: Uint8Array, out: number): Uint32Array {
  const n = xyz.length / 3, Q = new Float64Array(n * 11), lost = new Float32Array(n), rim = new Uint8Array(n);
  let tri = idx.slice(), many = tri.length / 3;
  const first = new Uint32Array(n + 1), round = new Uint32Array(tri.length), mark = new Int32Array(n).fill(-1), to = new Int32Array(n), cost = new Float32Array(n), held = new Uint8Array(n);
  /** which triangles stand round each corner */
  const gather = (): void => {
    first.fill(0);
    for (let i = 0; i < many * 3; i++) first[tri[i] + 1]++;
    for (let i = 0; i < n; i++) first[i + 1] += first[i];
    const at = first.slice();
    for (let i = 0; i < many * 3; i++) round[at[tri[i]]++] = (i / 3) | 0;
  };
  gather();
  for (let t = 0; t < many; t++) {
    const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
    const ux = xyz[b] - xyz[a], uy = xyz[b + 1] - xyz[a + 1], uz = xyz[b + 2] - xyz[a + 2], vx = xyz[c] - xyz[a], vy = xyz[c + 1] - xyz[a + 1], vz = xyz[c + 2] - xyz[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const w = Math.sqrt(x * x + y * y + z * z);
    if (w > 0) { x /= w; y /= w; z /= w; }
    const d = -(x * xyz[a] + y * xyz[a + 1] + z * xyz[a + 2]);
    for (let k = 0; k < 3; k++) {
      const q = tri[t * 3 + k] * 11;
      Q[q] += w * x * x; Q[q + 1] += w * x * y; Q[q + 2] += w * x * z; Q[q + 3] += w * x * d; Q[q + 4] += w * y * y; Q[q + 5] += w * y * z; Q[q + 6] += w * y * d; Q[q + 7] += w * z * z; Q[q + 8] += w * z * d; Q[q + 9] += w * d * d; Q[q + 10] += w;
    }
  }
  // the rim: a corner with a neighbour that only one triangle joins to it (or three)
  const met = new Uint8Array(n);
  for (let u = 0; u < n; u++) {
    for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) met[tri[round[i] * 3 + k]]++;
    for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) { const v = tri[round[i] * 3 + k]; if (v !== u && met[v] && met[v] !== 2) rim[u] = 1; }
    for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) met[tri[round[i] * 3 + k]] = 0;
  }
  const looks = (u: number, v: number): number => {
    let a = 0, b = 0;
    for (let k = 0; k < 3; k++) { const d = (nk[u * 4 + k] - nk[v * 4 + k]) / 127, e = (rgba[u * 4 + k] - rgba[v * 4 + k]) / 255; a += d * d; b += e * e; }
    return out * Math.sqrt(a * NORMAL * NORMAL + b * PAINT * PAINT);
  };
  /** how far from its faces a corner lies when it moves from u to v, squared */
  const off = (u: number, v: number): number => {
    const q = u * 11, r = v * 11, x = xyz[v * 3], y = xyz[v * 3 + 1], z = xyz[v * 3 + 2];
    const e = (Q[q] + Q[r]) * x * x + (Q[q + 4] + Q[r + 4]) * y * y + (Q[q + 7] + Q[r + 7]) * z * z + (Q[q + 9] + Q[r + 9])
      + 2 * ((Q[q + 1] + Q[r + 1]) * x * y + (Q[q + 2] + Q[r + 2]) * x * z + (Q[q + 5] + Q[r + 5]) * y * z + (Q[q + 3] + Q[r + 3]) * x + (Q[q + 6] + Q[r + 6]) * y + (Q[q + 8] + Q[r + 8]) * z);
    return Math.max(e, 0) / Math.max(Q[q + 10] + Q[r + 10], 1e-12);
  };
  /** whether the triangles round u stay on their right side when it goes to v, and nothing is pinched */
  const whole = (u: number, v: number, stamp: number): boolean => {
    let both = 0;
    for (let i = first[v]; i < first[v + 1]; i++) for (let k = 0; k < 3; k++) mark[tri[round[i] * 3 + k]] = stamp;
    for (let i = first[u]; i < first[u + 1]; i++) {
      const t = round[i] * 3, k = tri[t] === u ? 0 : tri[t + 1] === u ? 1 : 2, b = tri[t + (k + 1) % 3], c = tri[t + (k + 2) % 3];
      if (b !== v && mark[b] === stamp) { both++; mark[b] = -1; }
      if (c !== v && mark[c] === stamp) { both++; mark[c] = -1; }
      if (b === v || c === v) continue;
      const B = b * 3, C = c * 3, X = xyz[B], Y = xyz[B + 1], Z = xyz[B + 2], ex = xyz[C] - X, ey = xyz[C + 1] - Y, ez = xyz[C + 2] - Z;
      const ax = xyz[u * 3] - X, ay = xyz[u * 3 + 1] - Y, az = xyz[u * 3 + 2] - Z, bx = xyz[v * 3] - X, by = xyz[v * 3 + 1] - Y, bz = xyz[v * 3 + 2] - Z;
      const px = ey * az - ez * ay, py = ez * ax - ex * az, pz = ex * ay - ey * ax, qx = ey * bz - ez * by, qy = ez * bx - ex * bz, qz = ex * by - ey * bx, d = px * qx + py * qy + pz * qz;
      if (d <= 0 || d * d <= 0.0625 * (px * px + py * py + pz * pz) * (qx * qx + qy * qy + qz * qz)) return false;
    }
    return both === 2;
  };
  let stamp = 0;
  for (let pass = 0; pass < 24; pass++) {
    // each corner's best neighbour
    const may: number[] = [], most = (out * 0.8) ** 2;
    for (let u = 0; u < n; u++) {
      if (rim[u] || first[u] === first[u + 1]) continue;
      if (pass && !held[u] && (to[u] < 0 || !held[to[u]])) { if (to[u] >= 0) may.push(u); continue; } // (nothing has moved there)
      to[u] = -1;
      let best = most, at = -1;
      for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) {
        const v = tri[round[i] * 3 + k];
        if (v === u) continue;
        let e = off(u, v);
        if (e >= best) continue;
        e += (lost[u] + looks(u, v)) ** 2;
        if (e < best) { best = e; at = v; }
      }
      if (at >= 0) { to[u] = at; cost[u] = best; may.push(u); }
    }
    may.sort((a, b) => cost[a] - cost[b]);
    held.fill(0);
    let moved = 0;
    const limit = cost[may[(may.length * 0.6) | 0]] ?? 0; // (the dearest wait: cheaper ways may open first)
    for (const u of may) {
      const v = to[u];
      if (cost[u] > limit && moved > 0) break;
      if (held[u] || held[v] || !whole(u, v, ++stamp)) continue;
      for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) held[tri[round[i] * 3 + k]] = 1; // (what stands round it has changed: next time)
      for (let k = 0; k < 11; k++) Q[v * 11 + k] += Q[u * 11 + k];
      lost[v] = Math.max(lost[v], lost[u] + looks(u, v));
      for (let i = first[u]; i < first[u + 1]; i++) for (let k = 0; k < 3; k++) if (tri[round[i] * 3 + k] === u) tri[round[i] * 3 + k] = v;
      moved++;
    }
    let left = 0;
    for (let t = 0; t < many; t++) {
      const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
      if (a === b || b === c || a === c) continue;
      tri[left * 3] = a; tri[left * 3 + 1] = b; tri[left * 3 + 2] = c; left++;
    }
    const few = many - left < many * 0.004;
    many = left;
    if (few) break;
    gather();
  }
  tri = tri.slice(0, many * 3);
  return tri;
}

export function coarser({ tiles }: CoarserAsk): Coarser[] {
  return tiles.map(({ xyz, nk, rgba, idx }) => {
    const parts: Uint32Array[] = [], from = [0];
    let last = idx;
    for (const out of OUT) {
      const got = simplify(last, xyz, nk, rgba, out), worth = got.length < last.length * 0.8;
      if (worth) { parts.push(got); last = got; }
      from.push(from[from.length - 1] + (worth ? got.length : 0));
    }
    const all = new Uint32Array(from[from.length - 1]);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return { idx: all, from };
  });
}
