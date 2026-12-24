// Sums over squares of numbers, row after row from the northwest.

/** Metres from each cell to the nearest one that is marked, middle to middle (Felzenszwalb and Huttenlocher's two sweeps); `cap` where there is none so near. */
export function distance(on: (o: number) => boolean, n: number, cell: number, cap: number): Float32Array<ArrayBuffer> {
  const top = (cap / cell) ** 2, d = new Float32Array(n * n), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  // down the columns and up again, a row at a time: plain counting
  for (let i = 0; i < n; i++) d[i] = on(i) ? 0 : 1e6 + 1;
  for (let o = n; o < n * n; o++) d[o] = on(o) ? 0 : d[o - n] + 1;
  for (let i = 0, o = n * n - n; i < n; i++, o++) if (d[o] > 1e6 + 1) d[o] = 1e6 + 1;
  for (let o = n * n - n - 1; o >= 0; o--) { const c = d[o + n] + 1; if (c < d[o]) d[o] = c; }
  for (let j = 0; j < n; j++) {
    const r = j * n;
    // (what is marked is its own nearest and only the ends of a run of it are anybody else's; what lies too far down its column is nobody's)
    let k = -1, all = true;
    for (let q = 0; q < n; q++) {
      const c = d[r + q], e = c * c;
      f[q] = e;
      if (c) all = false; else if (q && q < n - 1 && !d[r + q - 1] && !d[r + q + 1]) continue;
      if (e >= top) continue;
      let s = -Infinity;
      while (k >= 0) { s = (e + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); if (s > z[k]) break; k--; s = -Infinity; }
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    if (k < 0) { d.fill(cap, r, r + n); continue; }
    if (all) continue;
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; if (!f[q]) { d[r + q] = 0; continue; } const w = q - v[k]; d[r + q] = Math.min(cap, Math.sqrt(w * w + f[v[k]]) * cell); }
  }
  return d;
}

/** Each cell the mean of the square round it, `r` cells each way; done twice it is all but a bell. Works in place. */
export function blur(a: Float32Array, n: number, r: number, times = 2): Float32Array {
  if (r < 1) return a;
  const line = new Float32Array(n), w = 2 * r + 1, sum = new Float64Array(n), rows = new Float32Array((r + 1) * n);
  for (let t = 0; t < times; t++) {
    for (let o = 0; o < n * n; o += n) {
      let s = a[o] * (r + 1);
      for (let i = 0; i < n; i++) line[i] = a[o + i];
      for (let i = 1; i <= r; i++) s += line[Math.min(n - 1, i)];
      for (let i = 0; i < n; i++) { a[o + i] = s / w; s += line[Math.min(n - 1, i + r + 1)] - line[Math.max(0, i - r)]; }
    }
    // the columns all at once, a row at a time (one after another they would each run through the whole of the memory): `rows` keeps the last r + 1 as they were
    for (let q = 0; q < n; q++) sum[q] = a[q] * (r + 1);
    for (let i = 1; i <= r; i++) { const o = Math.min(n - 1, i) * n; for (let q = 0; q < n; q++) sum[q] += a[o + q]; }
    const last = new Float32Array(a.subarray(n * n - n, n * n));
    for (let i = 0; i < n; i++) {
      const o = i * n, here = (i % (r + 1)) * n, was = (Math.max(0, i - r) % (r + 1)) * n, far = i + r + 1, next = far * n;
      rows.set(a.subarray(o, o + n), here);
      if (far < n) for (let q = 0; q < n; q++) { const s = sum[q]; a[o + q] = s / w; sum[q] = s + (a[next + q] - rows[was + q]); }
      else for (let q = 0; q < n; q++) { const s = sum[q]; a[o + q] = s / w; sum[q] = s + (last[q] - rows[was + q]); }
    }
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
