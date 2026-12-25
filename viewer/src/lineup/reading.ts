// What a photo says by itself: where its edges run, which way is up, where the sky is and what is nearer than what.
import { lens, rotation } from './camera';
import type { Reading } from './types';

export interface Picture { data: Uint8ClampedArray | Uint8Array; w: number; h: number }
const RAD = Math.PI / 180;

/** Grey, at another size, every pixel the mean of what it covers (or between its neighbours when made larger). */
export function gray(p: Picture, w: number, h: number): Float32Array {
  const { data } = p, small = new Float32Array(p.w * p.h);
  for (let i = 0, k = 0; i < small.length; i++, k += 4) small[i] = 0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2];
  return resize(small, p.w, p.h, w, h);
}
export function resize(a: Float32Array, w0: number, h0: number, w: number, h: number): Float32Array {
  const across = new Float32Array(w * h0), out = new Float32Array(w * h);
  const line = (n0: number, n: number, put: (i: number, k: number, s: number) => void) => {
    const r = n0 / n;
    for (let i = 0; i < n; i++) {
      if (r > 1) { const a0 = i * r, a1 = a0 + r; for (let k = Math.floor(a0); k < Math.min(n0, Math.ceil(a1)); k++) { const s = (Math.min(k + 1, a1) - Math.max(k, a0)) / r; if (s > 0) put(i, k, s); } }
      else { const c = Math.max(0, Math.min(n0 - 1, (i + 0.5) * r - 0.5)), k = Math.min(n0 - 1, Math.floor(c)), s = c - k; put(i, k, 1 - s); if (s > 0) put(i, k + 1, s); }
    }
  };
  line(w0, w, (i, k, s) => { for (let y = 0; y < h0; y++) across[y * w + i] += a[y * w0 + k] * s; });
  line(h0, h, (j, k, s) => { const o = j * w, q = k * w; for (let x = 0; x < w; x++) out[o + x] += across[q + x] * s; });
  return out;
}
export function blur(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3)), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), sum = k.reduce((s, v) => s + v, 0), t = new Float32Array(a.length), out = new Float32Array(a.length);
  const edge = (i: number, n: number) => (i < 0 ? Math.min(n - 1, -i) : i >= n ? Math.max(0, 2 * n - 2 - i) : i);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * a[y * w + (x + i >= 0 && x + i < w ? x + i : edge(x + i, w))]; t[y * w + x] = s / sum; }
  for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) { const q = edge(y + i, h) * w, f = k[i + r] / sum; for (let x = 0; x < w; x++) out[y * w + x] += f * t[q + x]; }
  return out;
}
export function slopes(g: Float32Array, w: number, h: number): { x: Float32Array; y: Float32Array; size: Float32Array } {
  const X = new Float32Array(w * h), Y = new Float32Array(w * h), S = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, a = g[i - w - 1], b = g[i - w], c = g[i - w + 1], d = g[i - 1], e = g[i + 1], f = g[i + w - 1], k = g[i + w], l = g[i + w + 1];
    X[i] = c + 2 * e + l - a - 2 * d - f; Y[i] = f + 2 * k + l - a - 2 * b - c; S[i] = Math.hypot(X[i], Y[i]);
  }
  return { x: X, y: Y, size: S };
}
/** Thin edges: the ridge of the slope, from `low` on where it hangs together with something over `high`. */
export function edges(s: { x: Float32Array; y: Float32Array; size: Float32Array }, w: number, h: number, low: number, high: number): Uint8Array {
  const out = new Uint8Array(w * h), todo: number[] = [], m = s.size;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = m[i];
    if (v < low) continue;
    const a = Math.abs(s.x[i]), b = Math.abs(s.y[i]), o = a > 2.414 * b ? 1 : b > 2.414 * a ? w : s.x[i] * s.y[i] > 0 ? w + 1 : w - 1;
    if (v > m[i - o] && v >= m[i + o]) { out[i] = v > high ? 2 : 1; if (v > high) todo.push(i); }
  }
  while (todo.length) { const i = todo.pop()!; for (const o of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]) if (out[i + o] === 1) { out[i + o] = 2; todo.push(i + o); } }
  for (let i = 0; i < out.length; i++) out[i] = out[i] === 2 ? 1 : 0;
  return out;
}
/** How far every pixel is from the nearest marked one, up to `most`. */
export function distances(on: Uint8Array, w: number, h: number, most: number): Float32Array {
  const d = new Float32Array(w * h), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 0 : most;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - w] + 1); if (x) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x) v = Math.min(v, d[i + w - 1] + D); } d[i] = v; }
  return d;
}

/** Tilt and roll for several lenses, told from the edges that ought to be upright: under the right tilt they all point at one spot in the sky. */
export interface Upright { f: number[]; pitch: number[]; roll: number[]; /** share of the near-upright edges that agree */ share: number[]; count: number }
export function upright(p: Picture, fovs: number[]): Upright {
  const k = 480 / Math.max(p.w, p.h), w = Math.round(p.w * k), h = Math.round(p.h * k), g = blur(gray(p, w, h), w, h, 1), s = slopes(g, w, h);
  const xx = new Float32Array(w * h), xy = new Float32Array(w * h), yy = new Float32Array(w * h);
  for (let i = 0; i < xx.length; i++) { xx[i] = s.x[i] * s.x[i]; xy[i] = s.x[i] * s.y[i]; yy[i] = s.y[i] * s.y[i]; }
  const A = blur(xx, w, h, 2.5), B = blur(xy, w, h, 2.5), C = blur(yy, w, h, 2.5), U: number[] = [], V: number[] = [], T: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, m = s.size[i];
    if (m < 30 || m < s.size[i - 1] || m < s.size[i + 1] || Math.abs(s.x[i]) < 1.7 * Math.abs(s.y[i]) || Math.hypot(A[i] - C[i], 2 * B[i]) < 0.7 * (A[i] + C[i])) continue;
    U.push(x + 0.5 - w / 2); V.push(y + 0.5 - h / 2); T.push(0.5 * Math.atan2(2 * B[i], A[i] - C[i]) + Math.PI / 2);
  }
  const n = U.length, every = Math.max(1, n / 1600), pick: number[] = [];
  for (let i = 0; i < n; i += every) pick.push(Math.floor(i));
  const at = Float64Array.from(pick, (i) => U[i]), up = Float64Array.from(pick, (i) => V[i]), sin = Float64Array.from(pick, (i) => Math.sin(T[i])), cos = Float64Array.from(pick, (i) => Math.cos(T[i]));
  const out: Upright = { f: [], pitch: [], roll: [], share: [], count: n };
  for (const fov of fovs) {
    const f = Math.max(p.w, p.h) / 2 / Math.tan((fov * RAD) / 2), F = f * k;
    const agree = (pitch: number, roll: number, sigma: number) => {
      const r = rotation(0, pitch, roll), a = r[3], b = r[4], c = r[5], most = (4 * sigma * RAD) ** 2, k2 = 1 / (2 * (sigma * RAD) ** 2); let t = 0;
      for (let i = 0; i < at.length; i++) { const dx = a + (at[i] / F) * c, dy = b - (up[i] / F) * c, e = sin[i] * dx + cos[i] * dy, q = (e * e) / (dx * dx + dy * dy); if (q < most) t += Math.exp(-q * k2); }
      return t;
    };
    let best = [-1, 0, 0];
    for (let a = -20; a <= 46; a += 2) for (let b = -10; b <= 10; b += 2) { const v = agree(a, b, 2.4); if (v > best[0]) best = [v, a, b]; }
    for (const step of [1, 0.5, 0.25]) { best[0] = -1; const [, a, b] = best; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const v = agree(a + i * step, b + j * step, 1.6); if (v > best[0]) best = [v, a + i * step, b + j * step]; } }
    out.f.push(f); out.pitch.push(best[1]); out.roll.push(best[2]); out.share.push(best[0] / Math.max(1, pick.length));
  }
  return out;
}
/** The same for a lens between those tried. */
export function tilt(u: Upright, f: number): [pitch: number, roll: number, share: number] {
  let i = 0;
  while (i < u.f.length - 2 && f > u.f[i + 1]) i++; // (they are in order, longest view last)
  if (u.f.length < 2) return [u.pitch[0], u.roll[0], u.share[0]];
  const t = Math.max(0, Math.min(1, Math.log(f / u.f[i]) / Math.log(u.f[i + 1] / u.f[i]))), g = (a: number[]) => a[i] * (1 - t) + a[i + 1] * t;
  return [g(u.pitch), g(u.roll), g(u.share)];
}

/** Sky without a network: what hangs together from the top edge down without crossing an edge, and is bright or blue. */
export function plainSky(p: Picture): { sky: Uint8Array; w: number; h: number } {
  const k = Math.min(1, 256 / Math.max(p.w, p.h)), w = Math.round(p.w * k), h = Math.round(p.h * k), ch = [0, 1, 2].map((c) => { const a = new Float32Array(p.w * p.h); for (let i = 0; i < a.length; i++) a[i] = p.data[i * 4 + c]; return blur(resize(a, p.w, p.h, w, h), w, h, 0.8); });
  const s = ch.map((c) => slopes(c, w, h).size), steep = new Uint8Array(w * h), sky = new Uint8Array(w * h);
  for (let i = 0; i < steep.length; i++) steep[i] = Math.max(s[0][i], s[1][i], s[2][i]) > 34 ? 1 : 0;
  const wide = distances(steep, w, h, 3), todo: number[] = [];
  const like = (i: number) => wide[i] > 1 && (ch[2][i] >= ch[0][i] - 12 || ch[0][i] + ch[1][i] + ch[2][i] > 480);
  for (let x = 0; x < w; x++) for (const i of [x + w, x + 2 * w]) if (like(i) && !sky[i]) { sky[i] = 1; todo.push(i); }
  while (todo.length) { const i = todo.pop()!, x = i % w; for (const [o, ok] of [[1, x < w - 1], [-1, x > 0], [w, i + w < w * h], [-w, i >= w]] as const) if (ok && !sky[i + o] && like(i + o)) { sky[i + o] = 1; todo.push(i + o); } }
  const near = distances(sky, w, h, 3); // back out over the margin kept from the edges
  for (let i = 0; i < sky.length; i++) if (near[i] < 1.6 && !steep[i]) sky[i] = 1;
  for (let x = 0; x < 2 * w; x++) if (sky[x + 2 * w - (x >= w ? w : 0)]) sky[x] = 1;
  let n = 0; for (const v of sky) n += v;
  if (n < 0.01 * sky.length) sky.fill(0);
  return { sky, w, h };
}
/** The lowest row of the sky that is open to the top, column by column, in the photo's own pixels. */
export function skyline(sky: Uint8Array, w: number, h: number, W: number, H: number): Float32Array {
  const row = new Float32Array(w).fill(NaN), out = new Float32Array(W);
  for (let x = 0; x < w; x++) { let y = 0, last = -1, miss = 0; for (; y < h && miss < 3; y++) if (sky[y * w + x]) { last = y; miss = 0; } else miss++; if (last >= 0) row[x] = ((last + 1) * H) / h; }
  for (let x = 0; x < W; x++) out[x] = row[Math.min(w - 1, Math.floor((x * w) / W))];
  return out;
}
/** Everything above in one, from the network's depth if there is any. */
export function reading(p: Picture, depth: { near: Float32Array; w: number; h: number } | null): Reading {
  if (!depth) { const s = plainSky(p); return { ...s, near: null, skyline: skyline(s.sky, s.w, s.h, p.w, p.h) }; }
  const { w, h } = depth, sorted = Float32Array.from(depth.near).sort(), top = sorted[Math.floor(sorted.length * 0.99)] || 1, near = depth.near.map((v) => v / top), sky = new Uint8Array(w * h);
  for (let i = 0; i < sky.length; i++) sky[i] = near[i] < 0.012 ? 1 : 0;
  return { w, h, near, sky, skyline: skyline(sky, w, h, p.w, p.h) };
}
export { lens };
