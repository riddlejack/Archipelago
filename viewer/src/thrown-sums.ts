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

/** `base`: how high the ground lies. `lit`: the ground of a street with sun on it, as the fronts round it see it: for the four quarters, how much of what lies before a wall there is lit.
 *  Only as far as houses close that quarter off: open ground is in the light from all round already. */
export function thrownFloor({ tops, feet, cell, sun: [sx, sy, sz] }: { tops: Float32Array; feet: Float32Array; cell: number; sun: [number, number, number] }): { lit: Uint8Array; base: Float32Array } {
  const out = new Uint8Array(PLAN * PLAN * 4), flat = Math.hypot(sx, sz), base = new Float32Array(PLAN * PLAN), away = new Float32Array(PLAN * PLAN).fill(1e6);
  // the ground anywhere is that of the nearest house, near enough: handed on from cell to cell, once down the plan and once up
  for (let k = 0; k < PLAN * PLAN; k++) if (tops[k] > -1e5) { away[k] = 0; base[k] = feet[k]; }
  const from = (k: number, o: number, d: number): void => { if (away[o] + d < away[k]) { away[k] = away[o] + d; base[k] = base[o]; } };
  for (let j = 1; j < PLAN - 1; j++) for (let i = 1; i < PLAN - 1; i++) { const k = j * PLAN + i; from(k, k - 1, 1); from(k, k - PLAN, 1); from(k, k - PLAN - 1, 1.41); from(k, k - PLAN + 1, 1.41); }
  for (let j = PLAN - 2; j > 0; j--) for (let i = PLAN - 2; i > 0; i--) { const k = j * PLAN + i; from(k, k + 1, 1); from(k, k + PLAN, 1); from(k, k + PLAN + 1, 1.41); from(k, k + PLAN - 1, 1.41); }
  if (sy < 0.02) return { lit: out, base };
  const near = REACH / cell, lit = new Uint8Array(PLAN * PLAN), climb = flat > 1e-3 ? sy / flat : 1e3, ux = sx / (flat || 1), uz = sz / (flat || 1), most = Math.min(Math.ceil(90 / cell), Math.ceil(110 / climb / cell));
  for (let j = 0; j < PLAN; j++) for (let i = 0; i < PLAN; i++) {
    const k = j * PLAN + i;
    if (tops[k] > -1e5 || away[k] > near) continue;
    let sees = 1;
    for (let s = 1; s <= most; s++) {
      const x = Math.round(i + ux * s), z = Math.round(j + uz * s);
      if (x < 0 || z < 0 || x >= PLAN || z >= PLAN) break;
      if (tops[z * PLAN + x] - base[k] > s * cell * climb) { sees = 0; break; }
    }
    lit[k] = sees;
  }
  // seen from three metres up, what lies a few metres off counts most
  const steps = Math.min(64, Math.ceil(near)), W = new Float32Array(steps + 1), F: number[] = [];
  for (let s = 0; s <= steps; s++) { const d = s * cell + 0.8; W[s] = (3 * d * cell) / (9 + d * d) ** 1.5; }
  for (let c = 0; c < 4; c++) for (const off of [-0.5, 0, 0.5]) F.push(Math.cos(c * Math.PI / 2 + off), Math.sin(c * Math.PI / 2 + off));
  for (let j = 0; j < PLAN; j++) for (let i = 0; i < PLAN; i++) {
    const k = j * PLAN + i;
    if (away[k] > near) continue;
    for (let c = 0; c < 4; c++) {
      let all = 0;
      for (let r = c * 3; r < c * 3 + 3; r++) {
        let sum = lit[k] * W[0];
        for (let s = 1; s <= steps; s++) {
          const x = Math.round(i + F[r * 2] * s), z = Math.round(j + F[r * 2 + 1] * s);
          if (x < 0 || z < 0 || x >= PLAN || z >= PLAN) break;
          const o = z * PLAN + x;
          if (tops[o] > -1e5) { const h = tops[o] - base[k] - 2; if (h > 0) all += (sum * h) / Math.hypot(h, s * cell); break; }
          sum += lit[o] * W[s];
        }
      }
      out[k * 4 + c] = Math.min(255, (all / 3) * 255);
    }
  }
  return { lit: out, base };
}

/** What the walls with sun on them throw into the street before them. `W`: each stretch's middle, normal, length, foot, top, colour. */
export function thrownCast({ W, tops, feet, cell, x0, z0, sun: [sx, sy, sz] }: { W: Float64Array; tops: Float32Array; feet: Float32Array; cell: number; x0: number; z0: number; sun: [number, number, number] }): { a: Uint8Array; b: Uint8Array; floor: { lit: Uint8Array; base: Float32Array } } {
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
  return { a, b, floor: thrownFloor({ tops, feet, cell, sun: [sx, sy, sz] }) };
}

/**
 * The plan of the town for across-town.ts: how high every house stands, and what colour it is. `walls`: for each the corner it begins at, which way
 * it goes, how long it is, its foot and top, and its colour. Whoever comes from outside meets it at a wall, so that only the first metres behind each are filled.
 */
export function townPlan({ walls, x, z, wide, side, full }: { walls: Float32Array; x: number; z: number; wide: number; side: number; full: number }): { plan: Uint8Array; base: number; high: number } {
  const cell = wide / side, tops = new Float32Array(side * side), plan = new Uint8Array(side * side * 4), feet: number[] = [];
  for (let k = 5; k < walls.length; k += 10 * 16) feet.push(walls[k]);
  const base = feet.sort((a, b) => a - b)[feet.length >> 3] ?? 0;
  let high = 0;
  for (let k = 0; k < walls.length; k += 10) {
    const L = walls[k + 4], top = walls[k + 6] - base, dx = walls[k + 2], dz = walls[k + 3], n = Math.max(1, Math.ceil(L / (cell * 0.7)));
    if (!(top > 3)) continue;
    high = Math.max(high, top);
    const h = Math.round(Math.sqrt(Math.min(top / full, 1)) * 255), r = Math.round(Math.sqrt(Math.min(walls[k + 7], 1)) * 255), g = Math.round(Math.sqrt(Math.min(walls[k + 8], 1)) * 255), b = Math.round(Math.sqrt(Math.min(walls[k + 9], 1)) * 255);
    for (let i = 0; i <= n; i++) for (let d = 0.4; d < 14; d += cell * 0.7) {
      const u = Math.floor((walls[k] + (dx * L * i) / n + dz * d - x) / cell + side / 2), v = Math.floor((walls[k + 1] + (dz * L * i) / n - dx * d - z) / cell + side / 2), o = v * side + u;
      if (u < 0 || v < 0 || u >= side || v >= side || tops[o] >= top) continue;
      tops[o] = top;
      plan[o * 4] = h; plan[o * 4 + 1] = r; plan[o * 4 + 2] = g; plan[o * 4 + 3] = b;
    }
  }
  return { plan, base, high };
}
