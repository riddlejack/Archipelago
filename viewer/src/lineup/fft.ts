// The fast Fourier transform, on arrays whose length is a power of two. Real and imaginary parts lie apart.
export class FFT {
  private cos: Float64Array; private sin: Float64Array; private swap: Uint32Array;
  constructor(readonly n: number) {
    this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2); this.swap = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); this.swap[i] = r; }
  }
  /** In place, from `o` on; `back` turns it round (without the division by n). */
  run(re: Float64Array, im: Float64Array, o = 0, back = false): void {
    const { n, cos, sin, swap } = this, s = back ? 1 : -1;
    for (let i = 0; i < n; i++) { const j = swap[i]; if (j > i) { let t = re[o + i]; re[o + i] = re[o + j]; re[o + j] = t; t = im[o + i]; im[o + i] = im[o + j]; im[o + j] = t; } }
    for (let half = 1, stride = n / 2; half < n; half *= 2, stride /= 2) for (let i = 0; i < n; i += half * 2) for (let k = 0, t = 0; k < half; k++, t += stride) {
      const a = o + i + k, b = a + half, c = cos[t], d = s * sin[t], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
