// The sums of thrown.ts, which says what they are for. They run in a worker (aside.ts): a second of work when a town is opened,
// and half of one each time the sun has moved.

export const PLAN = 512;
/** How far it reaches, metres; the height and the distance at which a byte is full. */
export const REACH = 34, HIGH = 64, DEEP = 40;

/** From every place in the streets, to the four quarters: what stands highest against the sky as seen from the pavement.
 *  `tops` and `feet`: the roofs' edges on the plan, and the ground under them. */
export function thrownOpen({ tops, feet, cell }: { tops: Float32Array; feet: Float32Array; cell: number }): { high: Uint8Array; far: Uint8Array } {
  const H = new Float32Array(12), D = new Float32Array(12), high = new Uint8Array(PLAN * PLAN * 4), far = new Uint8Array(PLAN * PLAN * 4).fill(255), F = [], steps = Math.min(48, Math.ceil(DEEP / cell));
  for (let c = 0; c < 4; c++) for (const off of [-0.5, 0, 0.5]) F.push(Math.cos(c * Math.PI / 2 + off), Math.sin(c * Math.PI / 2 + off));
  for (let j = 0; j < PLAN; j++) {
    for (let i = 0; i < PLAN; i++) {
      const o = j * PLAN + i;
      let foot = 0, first = 1e9; // the ground here is that of the nearest house
      for (let r = 0; r < 12; r++) {
        const fx = F[r * 2], fz = F[r * 2 + 1];
        let steep = -1e9, own = -1e9;
        H[r] = -1e9; D[r] = DEEP;
        for (let s = 1; s <= steps; s++) {
          const x = Math.round(i + fx * s), z = Math.round(j + fz * s);
          if (x < 0 || z < 0 || x >= PLAN || z >= PLAN) break;
          const k = z * PLAN + x, t = tops[k];
          if (t < -1e5) continue;
          if (own < -1e8) { own = feet[k]; if (s < first) { first = s; foot = own; } }
          if ((t - own) / s > steep) { steep = (t - own) / s; H[r] = t; D[r] = s * cell; }
        }
      }
      for (let c = 0; c < 4; c++) {
        let h = 0, d = 0;
        for (let r = c * 3; r < c * 3 + 3; r++) { h += Math.max(0, H[r] - foot); d += D[r]; }
        high[o * 4 + c] = Math.min(255, (h / 3 / HIGH) * 255); far[o * 4 + c] = Math.min(255, (d / 3 / DEEP) * 255);
      }
    }
  }
  return { high, far };
}

/** What the walls with sun on them throw into the street before them. `W`: each stretch's middle, normal, length, foot, top, colour. */
export function thrownCast({ W, tops, cell, x0, z0, sun: [sx, sy, sz] }: { W: Float64Array; tops: Float32Array; cell: number; x0: number; z0: number; sun: [number, number, number] }): { a: Uint8Array; b: Uint8Array } {
  const top0 = (x: number, z: number): number => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= PLAN || j >= PLAN ? -1e6 : tops[j * PLAN + i];
  };
  const sum = new Float32Array(PLAN * PLAN * 9), flat = Math.hypot(sx, sz), reach = Math.ceil(REACH / cell);
  if (sy > 0.02) for (let w = 0; w < W.length; w += 10) {
    const x = W[w], z = W[w + 1], nx = W[w + 2], nz = W[w + 3], L = W[w + 4], foot = W[w + 5], top = W[w + 6], lit = sx * nx + sz * nz;
    if (lit < 0.03) continue;
    // up to where it stands in the shade of what is before it
    let shade = foot;
    if (flat > 1e-3) for (let t = cell; t < 90 && shade < top; t += cell * 0.8) shade = Math.max(shade, top0(x + nx * 0.7 + (sx / flat) * t, z + nz * 0.7 + (sz / flat) * t) - (t * sy) / flat);
    if (shade > top - 0.4) continue;
    const ci = Math.floor((x - x0) / cell), cj = Math.floor((z - z0) / cell);
    for (let j = Math.max(0, cj - reach); j <= Math.min(PLAN - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(PLAN - 1, ci + reach); i++) {
      const ax = x0 + (i + 0.5) * cell - x, az = z0 + (j + 0.5) * cell - z, deep = ax * nx + az * nz, r = Math.hypot(ax, az);
      if (deep < 0.6 || r > REACH) continue;
      if (r > 8 && top0(x + ax * 0.5 + nx * 0.6, z + az * 0.5 + nz * 0.6) > (shade + top) / 2) continue; // a house stands between
      const wide = Math.min(1.6, (L * deep) / (r * r)) * 0.5 * lit * (1 - (r / REACH) ** 4), k = (j * PLAN + i) * 9;
      sum[k] -= (ax / r) * wide; sum[k + 1] -= (az / r) * wide; sum[k + 2] += wide * (shade - foot); sum[k + 3] += wide * (top - foot);
      sum[k + 4] += wide * W[w + 7]; sum[k + 5] += wide * W[w + 8]; sum[k + 6] += wide * W[w + 9]; sum[k + 7] += wide * deep; sum[k + 8] += wide;
    }
  }
  const a = new Uint8Array(PLAN * PLAN * 4), b = new Uint8Array(PLAN * PLAN * 4), byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < PLAN * PLAN; i++) {
    const s = i * 9, o = i * 4, m = sum[s + 8] || 1;
    a[o] = 128 + Math.round(Math.max(-1, Math.min(1, sum[s])) * 127); a[o + 1] = 128 + Math.round(Math.max(-1, Math.min(1, sum[s + 1])) * 127);
    a[o + 2] = byte(sum[s + 2] / m / HIGH); a[o + 3] = byte(sum[s + 3] / m / HIGH);
    for (let c = 0; c < 3; c++) b[o + c] = byte(Math.sqrt(sum[s + 4 + c] / m));
    b[o + 3] = byte(sum[s + 7] / m / DEEP);
  }
  return { a, b };
}
