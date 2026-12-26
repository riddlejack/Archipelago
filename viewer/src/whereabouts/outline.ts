// WHERE THE LAND ENDS AND THE SKY BEGINS in a photo, column by column, for fit.ts. A row of the sky's edge may come from the network that reads the photo's
// depths (lineup/read.ts, `skyline`); it is then only moved to the sharpest edge close by. Without it the edge is found by itself: the path from left to
// right that follows strong edges and has as little as possible going on above it.
import type { Outline } from './fit';

/** how many points an outline has */
const POINTS = 256;

/** How fast light and colour change from one row to the next, after a light blur. */
function edges(px: Uint8ClampedArray, w: number, h: number): Float32Array {
  const g = new Float32Array(w * h), chan = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  for (let i = 0, o = 0; i < w * h; i++, o += 4) { const r = Math.sqrt(px[o]) * 16, m = Math.sqrt(px[o + 1]) * 16, b = Math.sqrt(px[o + 2]) * 16; chan[0][i] = 0.3 * r + 0.6 * m + 0.1 * b; chan[1][i] = 0.7 * (r - m); chan[2][i] = 0.7 * (m - b); }
  const t = new Float32Array(w * h);
  for (const c of chan) {
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) t[i] = (c[x ? i - 1 : i] + 2 * c[i] + c[x < w - 1 ? i + 1 : i]) / 4;
    for (let y = 2; y < h - 2; y++) for (let x = 0, i = y * w; x < w; x++, i++) g[i] += Math.abs(t[i + w] + 0.6 * t[i + 2 * w] - t[i - w] - 0.6 * t[i - 2 * w]) / 1.6;
  }
  return g;
}

/** The edge by itself. `NaN` where a column has no sky at its top. `along`: a row for each column that somebody has pointed at (NaN: nothing there); then the edge is
 *  looked for only close by it. */
export function skylineOf(px: Uint8ClampedArray, w: number, h: number, along?: ArrayLike<number>, /** the first edge below the sky, however faint, and not the strongest */ faint = true): Float32Array {
  const g = edges(px, w, h), cost = new Float32Array(w * h), from = new Int16Array(w * h), out = new Float32Array(w);
  // the sky's own grain counts for nothing: what goes on is measured against the photo's stronger edges
  const some = g.filter((_, i) => i % 97 === 0).sort(), mean = Math.max(1, some[Math.floor(some.length * 0.75)]);
  // what a column pays for ending the sky at a row: all that goes on above it, less the edge itself
  for (let x = 0; x < w; x++) for (let y = 0, sum = 0; y < h; y++) { const v = Math.min(8, g[y * w + x] / mean); cost[y * w + x] = sum * 0.12 - v * 1.5 + (y / h) * 1.5; sum += Math.max(0, v - 0.8); }
  // Near a line that somebody pointed at: the first edge below the clean sky, however faint, and not the stronger ones of snow and rock below it; or, where thin cloud
  // lies on the hills, just the strongest. Which is right shows only on the land.
  if (along) {
    const band = Math.max(6, h * 0.03), sky: number[] = [];
    for (let x = 0; x < w; x += 3) for (let y = Math.max(2, Math.floor(along[x] - 3 * band)); y < along[x] - 1.5 * band; y += 2) sky.push(g[y * w + x]);
    const grain = Math.max(0.35, sky.sort((a, b) => a - b)[Math.floor(sky.length * 0.6)] ?? 1);
    const top = Float32Array.from({ length: w }, (_, x) => { let m = 0; for (let y = Math.max(0, Math.ceil(along[x] - band)); y < Math.min(h, along[x] + band); y++) m = Math.max(m, g[y * w + x]); return m; });
    for (let x = 0; x < w; x++) for (let y = 0, sum = 0; y < h; y++) {
      const off = (y - along[x]) / band, e = g[y * w + x], v = faint ? Math.min(3, Math.max(0, e - 2 * grain) / Math.max(3 * grain, 0.2 * top[x])) : Math.min(8, e / mean);
      cost[y * w + x] = off === off ? (Math.abs(off) > 1 ? 1e4 * Math.abs(off) : 1.2 * off * off - v * 1.5 + (faint ? 0.35 * sum : 0)) : 0;
      if (off > -1) sum += v;
    }
  }
  const reach = Math.max(3, Math.round(h / 60)), a = new Float32Array(h), b = new Float32Array(h);
  for (let y = 0; y < h; y++) a[y] = cost[y * w];
  for (let x = 1; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let best = Infinity, at = y;
      for (let k = -reach; k <= reach; k++) { const q = y + k; if (q < 0 || q >= h) continue; const c = a[q] + Math.abs(k) * 0.25; if (c < best) { best = c; at = q; } }
      b[y] = best + cost[y * w + x]; from[y * w + x] = at;
    }
    a.set(b);
  }
  let y = 0; for (let q = 1; q < h; q++) if (a[q] < a[y]) y = q;
  for (let x = w - 1; x >= 0; x--) { out[x] = y < 3 || y > h - 4 || (along && !(along[x] === along[x])) ? NaN : y; if (x) y = from[y * w + x]; }
  return out;
}

/** The photo's outline (its pixels as a canvas gives them), with how much each stretch of it can be trusted. */
export function outlineOf(px: Uint8ClampedArray, w: number, h: number, skyline?: ArrayLike<number> | null, /** rows it may still be moved by, to the sharpest edge */ near = Math.max(3, Math.round(h / 70))): Outline {
  const row = skyline ? Float32Array.from(skyline) : skylineOf(px, w, h), g = edges(px, w, h), half = Math.max(w, h) / 2, n = Math.min(POINTS, w);
  const at = new Float32Array(w).fill(NaN), sharp = new Float32Array(w), x = new Float32Array(n), y = new Float32Array(n), t = new Float32Array(n);
  for (let c = 0; c < w; c++) {
    if (!(row[c] >= 2 && row[c] < h - 3)) continue;
    let best = 0, q = Math.round(row[c]);
    for (let r = Math.max(2, Math.round(row[c]) - near); r <= Math.min(h - 3, row[c] + near); r++) { const v = g[r * w + c] * Math.exp(-((((r - row[c]) / near) * 1.2) ** 2)); if (v > best) { best = v; q = r; } }
    const [p, m, s] = [g[(q - 1) * w + c], g[q * w + c], g[(q + 1) * w + c]], bow = p - 2 * m + s;
    at[c] = q + 0.5 + (bow < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (p - s)) / bow)) : 0); sharp[c] = m;
  }
  for (let k = 0; k < n; k++) {
    const a = Math.floor((k * w) / n), b = Math.floor(((k + 1) * w) / n), v: number[] = [];
    let e = 0;
    for (let c = a; c < b; c++) if (at[c] === at[c]) { v.push(at[c]); e += sharp[c]; }
    x[k] = ((a + b) / 2 - w / 2) / half;
    if (v.length < (b - a) / 2) continue;
    v.sort((p, q) => p - q);
    y[k] = (h / 2 - v[v.length >> 1]) / half; t[k] = Math.min(1, Math.max(0.15, (e / v.length - 1) / 6));
  }
  return { x, y, w: t, px: 1 / half };
}

/** Shares of the photo's width: from, to. */
export type Stretch = [number, number];
/** Only the stretches of an outline where the sky ends at far land, and not at a tree, a roof or a cloud, as somebody who looked at the photo says. */
export function only(o: Outline, land: Stretch[]): Outline {
  return { ...o, w: o.w.map((w, i) => { const at = (i + 0.5) / o.w.length; return land.some(([a, b]) => at >= a && at <= b) ? w : 0; }) };
}
/** Lines that somebody traced along the far land by eye (shares of the photo's width and height, each a stretch of its own), moved to the edge they meant: the first faint
 *  one, or (`faint` false) the strongest. */
export function traced(px: Uint8ClampedArray, w: number, h: number, lines: [number, number][][], faint = true): Outline {
  const row = new Float32Array(w).fill(NaN);
  for (const l of lines) { const s = [...l].sort((a, b) => a[0] - b[0]); for (let k = 1; k < s.length; k++) for (let x = Math.max(0, Math.ceil(s[k - 1][0] * w)); x < w && x <= s[k][0] * w; x++) row[x] = (s[k - 1][1] + ((s[k][1] - s[k - 1][1]) * (x / w - s[k - 1][0])) / Math.max(1e-6, s[k][0] - s[k - 1][0])) * h; }
  const o = outlineOf(px, w, h, skylineOf(px, w, h, row, faint), faint ? 2 : undefined);
  return { ...o, w: o.w.map((v) => (v ? Math.max(0.5, v) : 0)) };
}
/** The share of the width an outline speaks for. */
export const spoken = (o: Outline): number => o.w.reduce((n, w) => n + (w > 0 ? 1 : 0), 0) / o.w.length;
