// Sums over squares of numbers, row after row from the northwest.

/** Metres from each cell to the nearest one that is marked, middle to middle (Felzenszwalb and Huttenlocher's two sweeps); `cap` where there is none so near. */
export function distance(on: (o: number) => boolean, n: number, cell: number, cap: number): Float32Array<ArrayBuffer> {
  const top = (cap / cell) ** 2, d = new Float32Array(n * n), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  // down the columns: plain counting
  for (let i = 0; i < n; i++) {
    let c = 1e6;
    for (let j = 0, o = i; j < n; j++, o += n) { c = on(o) ? 0 : c + 1; d[o] = c; }
    c = 1e6;
    for (let j = n - 1, o = j * n + i; j >= 0; j--, o -= n) { c = d[o] === 0 ? 0 : c + 1; if (c < d[o]) d[o] = c; }
  }
  for (let j = 0; j < n; j++) {
    const r = j * n;
    let any = false;
    for (let i = 0; i < n; i++) { const q = d[r + i]; f[i] = Math.min(top * 4, q * q); if (f[i] < top) any = true; }
    if (!any) { d.fill(cap, r, r + n); continue; }
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const w = q - v[k]; d[r + q] = Math.min(cap, Math.sqrt(w * w + f[v[k]]) * cell); }
  }
  return d;
}

/** Each cell the mean of the square round it, `r` cells each way; done twice it is all but a bell. Works in place. */
export function blur(a: Float32Array, n: number, r: number, times = 2): Float32Array {
  if (r < 1) return a;
  const line = new Float32Array(n), w = 2 * r + 1;
  for (let t = 0; t < times; t++) for (const [step, jump] of [[1, n], [n, 1]]) for (let q = 0; q < n; q++) {
    const o = q * jump;
    let s = a[o] * (r + 1);
    for (let i = 0; i < n; i++) line[i] = a[o + i * step];
    for (let i = 1; i <= r; i++) s += line[Math.min(n - 1, i)];
    for (let i = 0; i < n; i++) { a[o + i * step] = s / w; s += line[Math.min(n - 1, i + r + 1)] - line[Math.max(0, i - r)]; }
  }
  return a;
}

/** A value between the middles of a square's cells. */
export function at(a: ArrayLike<number>, n: number, half: number, x: number, z: number): number {
  const c = (2 * half) / n, u = Math.min(n - 1.001, Math.max(0, (x + half) / c - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) / c - 0.5)), i = u | 0, j = v | 0, s = u - i, t = v - j, o = j * n + i;
  return (a[o] * (1 - s) + a[o + 1] * s) * (1 - t) + (a[o + n] * (1 - s) + a[o + n + 1] * s) * t;
}

/** Smooth made-up unevenness, about one on average between 0 and 1, whose lumps are `size` metres. */
export function lumps(x: number, z: number, size: number, seed = 1): number {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t);
  const h = (p: number, q: number) => { let k = Math.imul(p, 374761393) + Math.imul(q, 668265263) + Math.imul(seed, 1442695041); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
