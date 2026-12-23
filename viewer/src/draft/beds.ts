// THE PILE OF BEDS a layered land is cut from, read off the heights and the satellite's picture as photocopy/column.py reads it off a survey: in
// flat rock each bed is a cliff or a slope of its own colour at one height for miles. Every slope of the middle square is laid back to the
// height it was laid down at; how steep each height stands and what colour it has are the beds. Only where height alone tells the cliffs.
import type { ColumnDoc } from '../afar';
import { sun } from '../astro';
import type { Frame } from './frame';
import type { Land } from './plot';
import { at, blur } from './raster';
import type { Seen } from './sat';

/** metres of height to a step of the pile, how far the beds may be warped by, and the coarse grid that is told on */
const BIN = 2, SIDE = 1024, LAY = 32, NET = 128;
const LUM = [0.3, 0.6, 0.1] as const;

/** What the colours of the ground need of them (ground.ts, `colour`). */
export interface Beds {
  low: number; n: number; dip: [number, number]; half: number;
  /** red, green and blue of each step: as a cliff, then as a slope */
  colours: Float32Array;
  /** metres to add by place, LAY to a side; how much of the ground lies open in slopes, and how this place's light and hue differ from the pile's, NET to a side */
  lay: Float32Array; share: Float32Array; turn: Float32Array;
  /** how much steeper than its surroundings each step stands */
  hard: Float32Array;
  /** how much of the cliffs the height alone tells, and how many metres of beds there are */
  told: number; tall: number;
}

/** As a bell of `s` cells would smooth it. */
const soft = (a: Float32Array, n: number, s: number): Float32Array => blur(a, n, Math.max(1, Math.round((Math.sqrt(6 * s * s + 1) - 1) / 2)));
/** A line of numbers smoothed so, its ends drawn out. */
function bell(a: ArrayLike<number>, s: number): Float32Array {
  const n = a.length, r = Math.ceil(3 * s), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / s) ** 2)), all = w.reduce((p, q) => p + q, 0), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let k = -r; k <= r; k++) v += a[Math.min(n - 1, Math.max(0, i + k))] * w[k + r]; out[i] = v / all; }
  return out;
}
const pick = (a: number[], f: number): number => (a.length ? a.sort((p, q) => p - q)[Math.min(a.length - 1, Math.floor(a.length * f))] : 0);
const clip = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** The beds of this land, or null where it has none to speak of. */
export function beds(frame: Frame, land: Land, sat: Seen | null): Beds | null {
  const { h, n, cell, half } = land, N = n * n;
  if (!sat) return null;
  // ---- how much steeper each point is than the slope round it, and where there is a slope to speak of
  const s = new Float32Array(N), gx = new Float32Array(N), gz = new Float32Array(N);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(n - 1, j + 1);
    gx[o] = (h[j * n + b] - h[j * n + a]) / ((b - a) * cell); gz[o] = (h[d * n + i] - h[c * n + i]) / ((d - c) * cell);
    s[o] = Math.atan(Math.hypot(gx[o], gz[o]));
  }
  const broad = soft(s.slice(), n, 150 / cell), on = new Uint8Array(N);
  let many = 0, mean = 0;
  for (let o = 0; o < N; o++) if (broad[o] > 0.3 && broad[o] < 1.3) { on[o] = 1; many++; mean += s[o] - broad[o]; }
  if (many < 0.1 * N) return null;
  mean /= many;
  const d = s;
  for (let o = 0; o < N; o++) d[o] -= broad[o] + mean;
  // (relief.py, `layered`: how much of the steepness the height alone tells, a kilometre at a time)
  const K = Math.round(1024 / cell), got: number[] = [];
  for (let b = 0; b + K <= n; b += K) for (let a = 0; a + K <= n; a += K) {
    const c = new Map<number, [number, number]>();
    let m = 0, sum = 0, two = 0;
    for (let j = b; j < b + K; j++) for (let i = a; i < a + K; i++) { const o = j * n + i; if (!on[o]) continue; const v = d[o], q = Math.floor(h[o] / 8), e = c.get(q); m++; sum += v; two += v * v; if (e) { e[0]++; e[1] += v; } else c.set(q, [1, v]); }
    if (m < 0.3 * K * K) continue;
    const mid = sum / m;
    let own = 0;
    for (const [k, v] of c.values()) if (k > 30) own += k * (v / k - mid) ** 2;
    got.push(own / Math.max(two - m * mid * mid, 1e-6));
  }
  if (got.length < 2 || (pick(got, 0.5) - 0.24) / 0.16 < 0.2) return null;

  // ---- how the pile leans
  const step = Math.max(1, Math.floor(many / 60000)), P: number[] = [];
  for (let o = 0, k = 0; o < N; o++) if (on[o] && k++ % step === 0) P.push(o);
  const X = Float32Array.from(P, (o) => ((o % n) + 0.5) * cell - half), Z = Float32Array.from(P, (o) => (Math.floor(o / n) + 0.5) * cell - half), Y = Float32Array.from(P, (o) => h[o]), D = Float32Array.from(P, (o) => d[o]), all = D.reduce((p, v) => p + v * v, 0);
  const cnt = new Float32Array(4096), sum = new Float32Array(4096), told = (a: number, b: number, bin: number): number => {
    cnt.fill(0); sum.fill(0);
    for (let k = 0; k < P.length; k++) { const q = ((Y[k] + a * X[k] + b * Z[k]) / bin + 1000) & 4095; cnt[q]++; sum[q] += D[k]; }
    let v = 0;
    for (let q = 0; q < 4096; q++) if (cnt[q]) v += (sum[q] * sum[q]) / cnt[q];
    return v / Math.max(all, 1e-9);
  };
  let best = [told(0, 0, 6), 0, 0];
  for (const t of [0.01, 0.0035, 0.0012]) { const [, a0, b0] = best; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const v = told(a0 + i * t, b0 + j * t, 6); if (v > best[0]) best = [v, a0 + i * t, b0 + j * t]; } }
  const [, da, db] = best, y = new Float32Array(N);
  let low = Infinity, high = -Infinity;
  for (let o = 0; o < N; o++) { y[o] = h[o] + da * (((o % n) + 0.5) * cell - half) + db * ((Math.floor(o / n) + 0.5) * cell - half); if (on[o]) { low = Math.min(low, y[o]); high = Math.max(high, y[o]); } }
  low -= 60;
  const steps = Math.ceil((high + 60 - low) / BIN) + 1, bin = (v: number): number => clip(Math.floor((v - low) / BIN), 0, steps - 1);

  // ---- and how it is warped: each half kilometre slid up or down till its cliffs lie where the pile has them
  const k = Math.round(SIDE / cell), e = k >> 1, m = Math.floor(n / e) - 1, warp = new Float32Array(m * m), bend = (o: number): number => at(warp, m, (m * e * cell) / 2, ((o % n) + 0.5) * cell - ((m + 1) * e * cell) / 2, (Math.floor(o / n) + 0.5) * cell - ((m + 1) * e * cell) / 2);
  for (let turn = 0; turn < 2; turn++) {
    const c = new Float32Array(steps), v = new Float32Array(steps);
    for (let o = 0; o < N; o += 3) if (on[o]) { const q = bin(y[o] + (turn ? bend(o) : 0)); c[q]++; v[q] += d[o]; }
    const cs = bell(c, 1.5), vs = bell(v, 1.5), pile = cs.map((q, i) => (q > 20 ? vs[i] / q : 0)), much = new Float32Array(m * m), next = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const own = new Float32Array(steps), num = new Float32Array(steps);
      let t = 0;
      for (let b = j * e; b < j * e + k; b += 2) for (let a = i * e; a < i * e + k; a += 2) { const o = b * n + a; if (on[o]) { const q = bin(y[o]); own[q] += d[o]; num[q]++; t++; } }
      much[j * m + i] = t / ((k * k) / 4) + 1e-4;
      if (t < 500) continue;
      const score: number[] = [];
      for (let q = -30; q <= 30; q++) { let a = 0, b = 0; for (let r = Math.max(0, -q); r < Math.min(steps, steps - q); r++) if (num[r]) { const w = pile[r + q]; a += own[r] * w; b += num[r] * w * w; } score.push(a / Math.sqrt(Math.max(b, 1e-6))); }
      const top = Math.max(...score);
      let to = 30;
      score.forEach((q, r) => { if (q - 0.004 * top * Math.abs(r - 30) > score[to] - 0.004 * top * Math.abs(to - 30)) to = r; });
      next[j * m + i] = (to - 30) * BIN * much[j * m + i];
    }
    blur(next, m, 1); blur(much, m, 1);
    for (let q = 0; q < warp.length; q++) warp[q] = next[q] / much[q];
  }
  for (let o = 0; o < N; o++) y[o] += bend(o);
  const c = new Float32Array(steps), v = new Float32Array(steps);
  let two = 0;
  { const a = new Map<number, [number, number]>(); let t = 0; for (let o = 0; o < N; o++) if (on[o]) { const q = Math.floor(y[o] / 4), w = a.get(q); c[bin(y[o])]++; v[bin(y[o])] += d[o]; t += d[o] * d[o]; if (w) { w[0]++; w[1] += d[o]; } else a.set(q, [1, d[o]]); } for (const [q, w] of a.values()) two += (w * w) / q; two /= Math.max(t, 1e-9); }
  if (two < 0.15) return null;

  // ---- the colours, with the light of the satellite's morning taken out of them
  const S = new Float32Array(N * 3), day = Date.parse(sat.from[0]), stood = sun(frame.lat, frame.lon, day + (10.6 - frame.lon / 15) * 3.6e6), a = (stood.alt * Math.PI) / 180, way = (stood.az * Math.PI) / 180, slope = Math.tan(a), sat3 = [0, 1, 2].map((b) => { const q = new Float32Array(sat.n * sat.n); for (let o = 0; o < q.length; o++) q[o] = Math.max(0, sat.rgb[o * 3 + b]); return q; });
  const light = new Float32Array(N), dark = new Float32Array(N), reach = [...new Set(Array.from({ length: 14 }, (_, i) => Math.round((1800 / cell) ** (i / 13))))].map((q) => [Math.round(Math.sin(way) * q), Math.round(-Math.cos(way) * q)]);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const up = 1 / Math.sqrt(1 + gx[o] * gx[o] + gz[o] * gz[o]), face = Math.max(0, (Math.sin(a) - (gx[o] * Math.sin(way) - gz[o] * Math.cos(way)) * Math.cos(a)) * up) / Math.sin(a);
    for (const [p, q] of reach) { const u = i + p, w = j + q; if (u < 0 || w < 0 || u >= n || w >= n) break; if (h[w * n + u] - h[o] > Math.hypot(p, q) * cell * slope + 0.6) { dark[o] = 1; break; } }
    light[o] = (dark[o] ? 0 : face) * 0.84 + 0.16;
    const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half;
    for (let b = 0; b < 3; b++) S[o * 3 + b] = at(sat3[b], sat.n, sat.half, x, z);
  }
  blur(light, n, 1, 1); blur(dark, n, 1, 1);
  const kind = new Float32Array(N), good = new Uint8Array(N), lit = new Uint8Array(N);
  let rocks = 0;
  for (let o = 0; o < N; o++) {
    light[o] = clip(light[o], 0.2, 3);
    for (let b = 0; b < 3; b++) S[o * 3 + b] /= light[o];
    kind[o] = clip((Math.hypot(gx[o], gz[o]) - 0.75) / 0.4, 0, 1);
    lit[o] = dark[o] < 0.1 && light[o] > 0.7 ? 1 : 0;
    if (on[o] && lit[o] && S[o * 3 + 1] < 1.05 * S[o * 3]) { good[o] = 1; rocks++; } // (what is green there is no rock)
  }
  if (rocks < 5000) return null;
  const Q = Uint16Array.from(y, bin), some: number[] = [];
  for (let o = 0; o < N; o++) if (good[o]) some.push(o);
  const usual = [0, 1, 2].map((b) => pick(some.filter((_, i) => i % 97 === 0).map((o) => S[o * 3 + b]), 0.5));
  const count = [0, 1].map((w) => { const q = new Float32Array(steps); for (const o of some) q[Q[o]] += w ? 1 - kind[o] : kind[o]; return bell(q, 1); });
  // the mean of a picture over each step, as a cliff and as a slope
  const lay = (from: (o: number, b: number) => number): Float32Array => {
    const out = new Float32Array(2 * steps * 3), g = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(steps));
    for (const o of some) for (let b = 0; b < 3; b++) { const w = from(o, b), q = Q[o]; g[b][q] += w * kind[o]; g[3 + b][q] += w * (1 - kind[o]); }
    g.forEach((q, i) => { const r = bell(q, 1), f = i < 3 ? 0 : 1; for (let t = 0; t < steps; t++) out[(f * steps + t) * 3 + (i % 3)] = (r[t] + 30 * usual[i % 3]) / (count[f][t] + 30); });
    return out;
  };
  // a pixel of its is wider than most beds are tall: sought are the colours that, blurred as it blurs, give back what it saw
  const goal = lay((o, b) => S[o * 3 + b]), out = goal.slice(), worn = (o: number, b: number): number => out[Q[o] * 3 + b] * kind[o] + out[(steps + Q[o]) * 3 + b] * (1 - kind[o]);
  for (let turn = 0; turn < 4; turn++) {
    const seen = [0, 1, 2].map((b) => { const g = new Float32Array(N); for (let o = 0; o < N; o++) g[o] = worn(o, b); return blur(g, n, 1, 1); }), back = lay((o, b) => seen[b][o]);
    for (let q = 0; q < out.length; q++) out[q] = clip(out[q] * clip(goal[q] / Math.max(back[q], 0.004), 0.7, 1.4), 0.02, 0.8);
  }
  const lum = (f: number, t: number): number => { const q = (f * steps + t) * 3; return Math.max(1e-3, out[q] * LUM[0] + out[q + 1] * LUM[1] + out[q + 2] * LUM[2]); };
  // from above a cliff is a sliver, and how bright it is anybody's guess: as bright as the slopes above and below it, but for its own beds
  const wide = [0, 1].map((f) => { const w = Float32Array.from(count[f], (q) => q + 1e-3), a = bell(w.map((q, t) => q * lum(f, t)), 40 / BIN), b = bell(w, 40 / BIN); return a.map((q, t) => q / b[t]); });
  for (let t = 0; t < steps; t++) for (let b = 0; b < 3; b++) out[t * 3 + b] *= (0.92 * wide[1][t]) / Math.max(wide[0][t], 0.01);
  // sandstones and shales are red, white and green on one another; the beds of a grey land are all one stone, a little lighter or darker
  const gay = clip((pick(some.filter((_, i) => i % 41 === 0).map((o) => S[o * 3] / Math.max(S[o * 3 + 2], 1e-3)), 0.85) - 1.6) / 0.6, 0, 1), colours = new Float32Array(out.length);
  for (const f of [0, 1]) {
    const more = 1 + (f ? 0.05 : 0.6) * gay, w = count[f], total = w.reduce((p, q) => p + q, 0) || 1, own = [0, 0, 0];
    let mid = 0;
    for (let t = 0; t < steps; t++) { mid += (lum(f, t) * w[t]) / total; for (let b = 0; b < 3; b++) own[b] += ((out[(f * steps + t) * 3 + b] / lum(f, t)) * w[t]) / total; }
    const red = (q: number[]): number[] => { const r = q.map((p) => Math.max(p, 1e-3) ** more), l = Math.max(1e-3, r[0] * LUM[0] + r[1] * LUM[1] + r[2] * LUM[2]); return r.map((p) => p / l); }, mine = red(own.map((p) => p * gay + (p * 0.5 + 0.5) * (1 - gay)));
    for (let t = 0; t < steps; t++) { const l = lum(f, t), hue = red([0, 1, 2].map((b) => out[(f * steps + t) * 3 + b] / l)), bright = mid * (l / mid) ** (0.45 + 0.55 * gay); for (let b = 0; b < 3; b++) colours[(f * steps + t) * 3 + b] = (mine[b] + (hue[b] - mine[b]) * (0.08 + 0.92 * gay)) * bright; }
  }

  // ---- how each place differs from the pile's usual, told by open slopes that lay fairly in the sun
  const e2 = n / NET, share = new Float32Array(NET * NET), w = new Float32Array(NET * NET).fill(0.02), sums = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(NET * NET));
  for (let o = 0; o < N; o++) {
    const q = Math.floor(Math.floor(o / n) / e2) * NET + Math.floor((o % n) / e2), f = lit[o] && light[o] > 0.8 && light[o] < 1.3 && kind[o] < 0.3 ? 1.02 : 0.02;
    share[q] += on[o] / (e2 * e2); w[q] += f;
    for (let b = 0; b < 3; b++) { sums[b][q] += Math.min(S[o * 3 + b], 0.6) * f; sums[3 + b][q] += (colours[Q[o] * 3 + b] * kind[o] + colours[(steps + Q[o]) * 3 + b] * (1 - kind[o])) * f; }
  }
  for (const q of [w, ...sums]) blur(q, NET, 1);
  const turn = new Float32Array(NET * NET * 3);
  for (let q = 0; q < NET * NET; q++) { const r = [0, 1, 2].map((b) => sums[b][q] / Math.max(sums[3 + b][q], 0.004 * w[q])), l = Math.max(1e-3, r[0] * LUM[0] + r[1] * LUM[1] + r[2] * LUM[2]); for (let b = 0; b < 3; b++) turn[q * 3 + b] = clip(r[b] / l, 0.8, 1.25) * clip(l, 0.72, 1.3); }
  const put = new Float32Array(LAY * LAY), size = n / LAY;
  for (let j = 0; j < LAY; j++) for (let i = 0; i < LAY; i++) put[j * LAY + i] = Math.round(bend(Math.floor((j + 0.5) * size) * n + Math.floor((i + 0.5) * size)));
  return { low, n: steps, dip: [da, db], half, colours, lay: put, share, turn, told: two, tall: c.reduce((p, q) => p + (q > 40 ? BIN : 0), 0), hard: c.map((q, t) => (q > 40 ? v[t] / q : 0)) };
}

/** The colour of the ground at a spot, out of its beds; `steep`: metres up for each metre along. How much of it to believe is given back. */
export function worn(b: Beds, x: number, y: number, z: number, steep: number, out: number[]): number {
  if (Math.max(Math.abs(x), Math.abs(z)) > b.half) return 0;
  const c = (2 * b.half) / NET, i = clip(Math.floor((x + b.half) / c), 0, NET - 1), j = clip(Math.floor((z + b.half) / c), 0, NET - 1), share = clip(at(b.share, NET, b.half, x, z) * 1.6 - 0.3, 0, 1);
  if (share <= 0) return 0;
  const f = clip((y + b.dip[0] * x + b.dip[1] * z + at(b.lay, LAY, b.half, x, z) - b.low) / BIN - 0.5, 0, b.n - 1.001), q = Math.floor(f), t = f - q, k = clip((steep - 0.75) / 0.4, 0, 1), o = (j * NET + i) * 3;
  for (let a = 0; a < 3; a++) { const cliff = b.colours[q * 3 + a] * (1 - t) + b.colours[(q + 1) * 3 + a] * t, lies = b.colours[(b.n + q) * 3 + a] * (1 - t) + b.colours[(b.n + q + 1) * 3 + a] * t; out[a] = clip((cliff * k + lies * (1 - k)) * b.turn[o + a], 0.01, 0.92); }
  return share;
}

/** The pile as the page reads it at every pixel (column.py, `strip`): three lines, from the bottom up. Beds thinner than the heights tell apart are made up. */
export function strip(b: Beds, dice: (i: number) => number): { bin: Uint8Array<ArrayBuffer>; doc: Omit<ColumnDoc, 'beds'> } {
  const n = 4096, tall = b.n * BIN, wide = (12 * n) / tall, normal = (i: number): number => Math.sqrt(-2 * Math.log(Math.max(1e-6, dice(2 * i)))) * Math.cos(2 * Math.PI * dice(2 * i + 1));
  const read = (a: (t: number) => number): Float32Array => Float32Array.from({ length: n }, (_, i) => { const f = clip(((i + 0.5) * tall) / n / BIN - 0.5, 0, b.n - 1.001), q = Math.floor(f); return a(q) * (1 - (f - q)) + a(q + 1) * (f - q); });
  const own = new Float32Array(n), shut = new Float32Array(n);
  for (let i = 0, k = 0, top = 0, is = 0; i < n; i++) { const s = ((i + 0.5) * tall) / n; while (top < s) { top += clip(Math.exp(0.55 + 0.8 * normal(k)), 0.6, 9); is = normal(++k + 9000); } own[i] = is; shut[i] = Math.exp(-(((top - s) / 0.5) ** 2)); }
  const less = (a: Float32Array): Float32Array => { const m = bell(a, wide); return a.map((v, i) => v - m[i]); }, fine = less(own), hard = less(read((t) => b.hard[t])), out = new Uint8Array(3 * n * 4), sides: Float32Array[][] = [];
  for (const k of [0, 1]) {
    const q = [0, 1, 2].map((a) => read((t) => b.colours[(k * b.n + t) * 3 + a]).map((v) => Math.log(Math.max(v, 0.01)))), m = q.map((v) => bell(v, wide));
    sides.push(m);
    for (let i = 0; i < n; i++) { const o = (k * n + i) * 4, made = (0.1 * fine[i] - 0.28 * shut[i]) * (1 - 0.85 * k); for (let a = 0; a < 3; a++) out[o + a] = clip(Math.exp((q[a][i] - m[a][i]) * (1.2 - 0.7 * k) + made) * 128 + 0.5, 0, 255); out[o + 3] = clip(128.5 + 127 * clip(hard[i] * 1.6 + 0.1 * fine[i] - 0.35 * shut[i], -1, 1) * (1 - 0.5 * k), 0, 255); }
  }
  for (let i = 0; i < n; i++) { const o = (2 * n + i) * 4; for (let a = 0; a < 3; a++) out[o + a] = clip(Math.exp(sides[0][a][i] - sides[1][a][i]) * 128 + 0.5, 0, 255); out[o + 3] = 128; }
  return { bin: out, doc: { lines: 3, low: b.low, high: b.low + tall, dip: [+b.dip[0].toFixed(5), +b.dip[1].toFixed(5)], lay: { n: LAY, half: b.half, cx: 0, cz: 0, metres: [...b.lay] } } };
}
