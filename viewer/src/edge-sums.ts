// How far each pixel lies from the edge of what is painted: for lettering (signs.ts) and cut-out patterns (pattern-sums.ts).

/** Distance to the edge of what is painted, inside counted up from the middle and outside down, from a picture's alpha.
 *  Exact Euclidean distances by lower envelopes (Felzenszwalb and Huttenlocher), a half covered pixel counting as half inside. */
export function distances(rgba: Uint8ClampedArray, w: number, h: number, reach: number): Uint8Array {
  const steps = measure(rgba, w, h, reach);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
/** The same a step at a time, for between frames. */
export function* measure(rgba: Uint8ClampedArray, w: number, h: number, reach: number): Generator<void, Uint8Array> {
  const out = new Float32Array(w * h), inn = new Float32Array(w * h), m = Math.max(w, h), f = new Float32Array(m), z = new Float32Array(m + 1), v = new Uint16Array(m), BIG = 1e6;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    out[i] = a >= 0.999 ? 0 : a <= 0.001 ? BIG : Math.max(0, 0.5 - a) ** 2;
    inn[i] = a >= 0.999 ? BIG : a <= 0.001 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  const line = (g: Float32Array, at: number, step: number, n: number): void => {
    let k = 0;
    v[0] = 0; z[0] = -BIG * 9; z[1] = BIG * 9;
    for (let q = 0; q < n; q++) f[q] = g[at + q * step];
    for (let q = 1; q < n; q++) {
      let s: number;
      do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      v[++k] = q; z[k] = s; z[k + 1] = BIG * 9;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const r = v[j]; g[at + q * step] = f[r] + (q - r) * (q - r); }
  };
  for (const g of [out, inn]) {
    for (let x = 0; x < w; x++) { line(g, x, w, h); if (x % 160 === 159) yield; }
    yield;
    for (let y = 0; y < h; y++) { line(g, y * w, 1, w); if (y % 24 === 23) yield; }
    yield;
  }
  const d = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = Math.max(0, Math.min(255, Math.round(127.5 + ((Math.sqrt(inn[i]) - Math.sqrt(out[i])) / reach) * 127.5)));
  return d;
}

/** Many words at once, each drawn by itself, laid out on one sheet `side` wide (sign-atlas.ts). */
export function letterEdges({ words, side, high, reach }: { words: { rgba: Uint8ClampedArray; x: number; y: number; w: number; h: number }[]; side: number; high: number; reach: number }): Uint8Array {
  const px = new Uint8Array(side * high);
  for (const { rgba, x, y, w, h } of words) {
    const d = distances(rgba, w, h, reach);
    for (let j = 0; j < h && y + j < high; j++) px.set(d.subarray(j * w, (j + 1) * w), (y + j) * side + x);
  }
  return px;
}
