// The last step: from a camera that is about right to one whose lines lie on the photo's own.
//   Every straight edge of the houses that can be seen, and the outline of the land, is cut into short pieces. Along the normal of each piece the photo is read once:
//   how strong a line runs there, so many pixels to this side or that (`reads`). After that no picture is needed any more: a camera is as good as the lines its pieces
//   fall on, which takes a hundredth of a millisecond to add up. So thousands of cameras are tried, with the lens's own bend among the numbers, first on blurred lines
//   from far off, then on sharp ones. Then the houses may give a little: maps are a meter off here and there, and roofs more.
import { type View, rotation } from './camera';
import type { Draw } from './draw';
import { type Picture, blur, gray, resize, slopes } from './reading';
import type { Reading } from './types';

const RAD = Math.PI / 180;
/** Pixels on the longer side of the photo it is done at. */
const LONG = 1024;
/** Pieces are this long at most and at least, and read this far to each side, in half pixels. */
const MOST = 80, LEAST = 9, SIDE = 60, STEP = 0.5, N = (2 * SIDE) / STEP + 1;
/** What a house was moved by: meters east and south, and its roof up. */
export interface Moved { part: number; x: number; z: number; roof: number }
interface Piece { a: [number, number, number]; b: [number, number, number]; /** how much of a roof's rise each end takes part in */ up: [number, number]; part: number; kind: 'sky' | 'step' | 'corner' | 'land'; x: number; y: number; nx: number; ny: number; long: number; line: Float32Array; weight: number; soft: Float32Array }
export interface Settled { view: View; /** the lens's bend: a point r half-diagonals from the middle lies r * (1 + bend * r * r) from it in the photo */ bend: number; moved: Moved[]; /** share of the pieces' weight that has a line of the photo within 1.5 pixels of a thousand, before, after, and with the houses moved */ lies: [number, number, number]; pieces: number; score: [number, number] }
/** A camera with its lens's bend. */
type Eight = Float64Array;

/** What of a house can be a line: where two of its faces meet at an angle, or one ends. */
class Edges {
  private known = new Map<number, Float64Array>(); private lists: { from: Uint32Array; list: Uint32Array }[] = [];
  constructor(private draw: Draw) {}
  /** Six numbers an edge. */
  of(shell: number, part: number): Float64Array {
    const key = shell * 1e7 + part, had = this.known.get(key); if (had) return had;
    const { position: P, index: I, part: names } = this.draw.shells[shell];
    if (!this.lists[shell]) { // the triangles of every house together
      let most = 0; for (const p of names!) if (p > most) most = p; const from = new Uint32Array(most + 2); for (const p of names!) from[p + 1]++; for (let i = 1; i < from.length; i++) from[i] += from[i - 1];
      const put = from.slice(), list = new Uint32Array(names!.length); names!.forEach((p, t) => { list[put[p]++] = t; }); this.lists[shell] = { from, list };
    }
    const { from, list } = this.lists[shell], sides = new Map<string, { a: number; b: number; n: [number, number, number][] }>(), name = (v: number) => `${Math.round(P[v * 3] * 20)},${Math.round(P[v * 3 + 1] * 20)},${Math.round(P[v * 3 + 2] * 20)}`;
    for (let q = from[part]; q < from[part + 1]; q++) {
      const t = list[q] * 3, v = [I[t], I[t + 1], I[t + 2]], p = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), w = [0, 1, 2].map((c) => p[2][c] - p[0][c]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-6) continue;
      const names = v.map(name), way: [number, number, number] = [n[0] / l, n[1] / l, n[2] / l];
      for (let k = 0; k < 3; k++) { const m = (k + 1) % 3, id = names[k] < names[m] ? `${names[k]};${names[m]}` : `${names[m]};${names[k]}`, s = sides.get(id); if (s) s.n.push(way); else sides.set(id, { a: v[k], b: v[m], n: [way] }); }
    }
    const out: number[] = [];
    for (const { a, b, n } of sides.values()) {
      if (n.length > 1 && n.every((q) => Math.abs(q[0] * n[0][0] + q[1] * n[0][1] + q[2] * n[0][2]) > 0.94)) continue;
      const e = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]; if (Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) > 0.8) out.push(...e);
    }
    const done = Float64Array.from(out); this.known.set(key, done); return done;
  }
}

export class Settler {
  readonly w: number; readonly h: number; readonly k: number; private gx: Float32Array; private gy: Float32Array; private loud: Float32Array; private rim: Float32Array | null; private deep: Float32Array | null; private edges: Edges; private half: number;
  private shows: Reading['shows'];
  constructor(private draw: Draw, photo: Picture, read: Reading) {
    this.shows = read.shows;
    const k = this.k = LONG / Math.max(photo.w, photo.h), w = this.w = Math.round(photo.w * k), h = this.h = Math.round(photo.h * k), g = blur(gray(photo, w, h), w, h, 1.1), s = slopes(g, w, h);
    this.gx = s.x; this.gy = s.y; this.half = Math.hypot(w, h) / 2; this.edges = new Edges(draw);
    const W = w >> 3, H = h >> 3; this.loud = resize(blur(resize(s.size, w, h, W, H), W, H, 2.5), W, H, w, h);
    // how sky-like it is, for the edges that have the sky behind them
    let skies = 0; for (const v of read.sky) skies += v; this.rim = skies > 0.01 * read.sky.length && skies < 0.99 * read.sky.length ? blur(resize(Float32Array.from(read.sky), read.w, read.h, w, h), w, h, 2) : null;
    this.deep = read.near ? blur(resize(read.near, read.w, read.h, w, h).map((v) => Math.log(v + 0.01)), w, h, 1) : null;
  }
  /** Where a spot of the world falls in the photo, by a camera with a bent lens. */
  private put(c: Eight, r: number[], p: ArrayLike<number>, out: Float64Array): boolean {
    const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], d = -(x * r[2] + y * r[5] + z * r[8]); if (d < 0.5) return false;
    const u = (x * r[0] + y * r[3] + z * r[6]) / d * c[6] / this.half, v = -(x * r[1] + y * r[4] + z * r[7]) / d * c[6] / this.half, b = 1 + c[7] * Math.min(1.5, u * u + v * v);
    out[0] = this.w / 2 + u * b * this.half; out[1] = this.h / 2 + v * b * this.half; out[2] = d; return true;
  }
  /** Everything of the world that can be seen as a line from there, with what the photo has beside it. */
  reads(c: Eight, moved: Map<number, Moved>): Piece[] {
    const { w, h, draw } = this, r = rotation(c[3], c[4], c[5]), { depth, part, way } = draw.survey([c[0], c[1], c[2]], r, c[6], w, h, moved), out: Piece[] = [], seen = new Map<number, number>();
    for (let i = 0; i < part.length; i++) if (part[i] >= 0) seen.set(part[i], (seen.get(part[i]) ?? 0) + 1);
    const A = new Float64Array(3), B = new Float64Array(3), flat = c.slice(); flat[7] = 0;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : (y | 0) * w + (x | 0));
    for (const [id, count] of seen) {
      if (count < 40) continue;
      const shell = Math.floor(id / 1e7), name = id % 1e7, e = this.edges.of(shell, name), [foot, roof] = draw.spans(shell, name), m = moved.get(id), lift = (y: number) => Math.max(0, Math.min(1, (y - foot) / Math.max(1, roof - foot)));
      for (let q = 0; q < e.length; q += 6) {
        let a: [number, number, number] = [e[q], e[q + 1], e[q + 2]], b: [number, number, number] = [e[q + 3], e[q + 4], e[q + 5]]; const ua = lift(a[1]), ub = lift(b[1]), far = (s: [number, number, number]) => -((s[0] - c[0]) * r[2] + (s[1] - c[1]) * r[5] + (s[2] - c[2]) * r[8]);
        const push = (s: [number, number, number], u: number): [number, number, number] => (m ? [s[0] + m.x, s[1] + u * m.roof, s[2] + m.z] : s), da = far(push(a, ua)), db = far(push(b, ub));
        if (da < 1 && db < 1) continue;
        let ta = 0, tb = 1; if (da < 1) ta = (1 - da) / (db - da); if (db < 1) tb = (1 - da) / (db - da);
        const on = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], u = (t: number) => ua + (ub - ua) * t;
        this.put(flat, r, push(on(ta), u(ta)), A); this.put(flat, r, push(on(tb), u(tb)), B);
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < LEAST) continue;
        // only the part that lies in the photo
        let s0 = 0, s1 = 1; for (const [p, d, most] of [[A[0], B[0] - A[0], w], [A[1], B[1] - A[1], h]]) { if (Math.abs(d) < 1e-9) { if (p < 0 || p > most) s1 = -1; continue; } const x = (0 - p) / d, y = (most - p) / d; s0 = Math.max(s0, Math.min(x, y)); s1 = Math.min(s1, Math.max(x, y)); }
        if ((s1 - s0) * L < LEAST) continue;
        const dx = (B[0] - A[0]) / L, dy = (B[1] - A[1]) / L, nx = -dy, ny = dx, n = Math.ceil(((s1 - s0) * L) / 2), wa = A[2], wb = B[2], kinds = new Uint8Array(n + 2);
        for (let i = 0; i <= n; i++) {
          const s = s0 + ((s1 - s0) * i) / n, x = A[0] + (B[0] - A[0]) * s, y = A[1] + (B[1] - A[1]) * s, d = 1 / ((1 - s) / wa + s / wb), tol = 0.012 * d + 0.25, i1 = at(x + 1.6 * nx, y + 1.6 * ny), i2 = at(x - 1.6 * nx, y - 1.6 * ny); if (i1 < 0 || i2 < 0) continue;
          const d1 = depth[i1], d2 = depth[i2], own1 = part[i1] === id && Math.abs(d1 - d) < tol * 3, own2 = part[i2] === id && Math.abs(d2 - d) < tol * 3;
          if (!own1 && !own2) continue;
          if (own1 && own2) { const t = Math.abs(way[i1] - way[i2]); if (way[i1] !== way[i2] && (!way[i1] || !way[i2] || Math.min(t, 254 - t) > 18)) kinds[i] = 3; continue; }
          const o = own1 ? d2 : d1; if (o === Infinity) kinds[i] = own1 ? 1 : 4; else if (o > d + tol) kinds[i] = own1 ? 2 : 5;
        }
        for (let i = 0; i <= n;) {
          if (!kinds[i]) { i++; continue; }
          let j = i, miss = 0, last = i; while (j <= n && miss < 3 && (!kinds[j] || kinds[j] === kinds[i])) { if (kinds[j]) { last = j; miss = 0; } else miss++; j++; }
          const run = ((s1 - s0) * L * (last - i)) / n;
          if (run >= LEAST) { const many = Math.ceil(run / MOST); for (let g = 0; g < many; g++) {
            const f = (v: number) => { const s = s0 + ((s1 - s0) * v) / n, t = (s * wa) / ((1 - s) * wb + s * wa); return ta + (tb - ta) * t; }, t0 = f(i + ((last - i) * g) / many), t1 = f(i + ((last - i) * (g + 1)) / many);
            out.push(this.piece(on(t0), on(t1), [u(t0), u(t1)], id, kinds[i] % 3 === 1 ? 'sky' : kinds[i] % 3 === 2 ? 'step' : 'corner', c, r, m, kinds[i] < 3 ? 1 : -1)!);
          } }
          i = Math.max(last + 1, i + 1);
        }
      }
    }
    this.land(c, r, depth, part, out);
    return out.filter((p) => p);
  }
  /** Skylines and ridges of whatever is no house: found in the drawing, since they are no edge of any triangle. */
  private land(c: Eight, r: number[], depth: Float32Array, part: Int32Array, out: Piece[]): void {
    const { w, h } = this, open: { x: number; y: number; d: number; run: number[] }[] = [], X = 3, done: number[][] = [];
    for (let x = 1; x < w - 1; x += X) {
      const now: number[][] = [];
      for (let y = 2; y < h - 2; y++) { const i = y * w + x, a = depth[i - w], b = depth[i]; if (part[i] < 0 && b < Infinity && b > 60 && a > b * 1.12 + 3) now.push([x, y, b, a === Infinity ? 1 : 0]); }
      for (const q of now) { const o = open.find((o) => o.x === x - X && Math.abs(o.y - q[1]) < 9 && Math.abs(Math.log(o.d / q[2])) < 0.25 && o.run[3] === q[3]); if (o) { o.run.push(...q); o.x = x; o.y = q[1]; o.d = q[2]; } else open.push({ x, y: q[1], d: q[2], run: q }); }
      for (let k = open.length - 1; k >= 0; k--) if (open[k].x < x) done.push(open.splice(k, 1)[0].run);
    }
    done.push(...open.map((o) => o.run));
    const per = 14; for (const run of done) for (let k = 0; k + 5 <= run.length / 4; k += per) {
      const n = Math.min(per, run.length / 4 - k); if (n < 5) break; let sx = 0, sy = 0, xx = 0, xy = 0, sd = 0; for (let i = k; i < k + n; i++) { const x = run[i * 4], y = run[i * 4 + 1]; sx += x; sy += y; xx += x * x; xy += x * y; sd += 1 / run[i * 4 + 2]; }
      const slope = (xy - (sx * sy) / n) / (xx - (sx * sx) / n), at = (x: number): [number, number, number] => { const y = sy / n + slope * (x - sx / n), d = n / sd, a = (x + 0.5 - w / 2) / c[6], b = (h / 2 - y) / c[6]; return [c[0] + d * (r[0] * a + r[1] * b - r[2]), c[1] + d * (r[3] * a + r[4] * b - r[5]), c[2] + d * (r[6] * a + r[7] * b - r[8])]; };
      const p = this.piece(at(run[k * 4]), at(run[(k + n - 1) * 4]), [0, 0], -1, 'land', c, r); if (p) { if (!run[k * 4 + 3]) p.weight *= 0.5; out.push(p); }
    }
  }
  private piece(a: [number, number, number], b: [number, number, number], up: [number, number], part: number, kind: Piece['kind'], c: Eight, r: number[], m?: Moved, /** on which side of the normal the thing itself is */ side = 1): Piece | null {
    const { w, h, gx, gy, loud, rim, deep } = this, A = new Float64Array(3), B = new Float64Array(3), go = (s: [number, number, number], u: number) => (m ? [s[0] + m.x, s[1] + u * m.roof, s[2] + m.z] : s);
    if (!this.put(c, r, go(a, up[0]), A) || !this.put(c, r, go(b, up[1]), B)) return null;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 5) return null;
    const nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L, n = Math.max(5, Math.round(L / 2)), line = new Float32Array(N), pale = new Float32Array(N), skies = kind === 'sky' || (kind === 'land' && rim), stands = deep && kind !== 'corner', T = this.how.off;
    for (let i = 0; i < N; i++) {
      const o = i * STEP - SIDE; let s = 0, t = 0, q = 0, e = 0;
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n, x = A[0] + (B[0] - A[0]) * f + o * nx - 0.5, y = A[1] + (B[1] - A[1]) * f + o * ny - 0.5; if (x < 1 || y < 1 || x >= w - 2 || y >= h - 2) continue;
        const X = x | 0, Y = y | 0, u = x - X, v = y - Y, j = Y * w + X, g = (gx[j] * nx + gy[j] * ny) * (1 - u) * (1 - v) + (gx[j + 1] * nx + gy[j + 1] * ny) * u * (1 - v) + (gx[j + w] * nx + gy[j + w] * ny) * (1 - u) * v + (gx[j + w + 1] * nx + gy[j + w + 1] * ny) * u * v, z = g / (Math.abs(g) + 0.7 * loud[j] + 10);
        s += z; t += Math.abs(z); q++;
        if (stands) { const u1 = Math.max(0, Math.min(w - 1, Math.round(x + T * side * nx))), v1 = Math.max(0, Math.min(h - 1, Math.round(y + T * side * ny))), u2 = Math.max(0, Math.min(w - 1, Math.round(x - T * side * nx))), v2 = Math.max(0, Math.min(h - 1, Math.round(y - T * side * ny))); e += Math.max(0, Math.min(1, (deep![v1 * w + u1] - deep![v2 * w + u2]) / this.how.jump)); } else if (skies && rim) { const i1 = Math.round(y + 6 * ny) * w + Math.round(x + 6 * nx), i2 = Math.round(y - 6 * ny) * w + Math.round(x - 6 * nx); e += Math.abs((rim[i1] ?? 0) - (rim[i2] ?? 0)); }
      }
      if (q > n * 0.6) { line[i] = (0.75 * Math.abs(s) + 0.25 * t) / q; pale[i] = e / q; }
    }
    // what stands out from the rest beside it
    const mid = Float32Array.from(line).sort()[N >> 1]; for (let i = 0; i < N; i++) { line[i] = Math.max(0, line[i] - mid * 0.8); if (stands) line[i] *= this.how.floor + (1 - this.how.floor) * pale[i]; else if (skies && rim) line[i] *= 0.25 + Math.min(1, pale[i] * 1.6); }
    return { a, b, up, part, kind, x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, nx, ny, long: L, line, weight: Math.sqrt(Math.min(L, MOST)) * (kind === 'sky' ? 2 : kind === 'land' ? 2 : kind === 'step' ? 1 : 0.8) * (kind !== 'land' && Math.abs(b[1] - a[1]) < 0.7 * Math.hypot(b[0] - a[0], b[2] - a[2]) ? this.how.flat : 1), soft: line };
  }
  /** How far a piece is from where it was read, along its normal: its two ends. */
  private off(p: Piece, c: Eight, r: number[], m: Moved | undefined, out: Float64Array): boolean {
    const q = this.q, t = this.t; q[0] = p.a[0]; q[1] = p.a[1]; q[2] = p.a[2]; if (m) { q[0] += m.x; q[1] += p.up[0] * m.roof; q[2] += m.z; } if (!this.put(c, r, q, t)) return false; const a = (t[0] - p.x) * p.nx + (t[1] - p.y) * p.ny;
    q[0] = p.b[0]; q[1] = p.b[1]; q[2] = p.b[2]; if (m) { q[0] += m.x; q[1] += p.up[1] * m.roof; q[2] += m.z; } if (!this.put(c, r, q, t)) return false; const b = (t[0] - p.x) * p.nx + (t[1] - p.y) * p.ny;
    out[0] = a; out[1] = b; return true;
  }
  private q = new Float64Array(3); private t = new Float64Array(3); private o = new Float64Array(2);
  /** The lines as they look from farther off: blurred by so many pixels. */
  private soften(all: Piece[], sigma: number): void {
    const n = Math.ceil((sigma * 2.5) / STEP), k = Float32Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-(((i - n) * STEP) ** 2) / (2 * sigma * sigma))); let top = 0; for (const v of k) top += v; const by = 1 / Math.sqrt(top * 1.2);
    for (const p of all) { const s = new Float32Array(N), l = p.line; for (let i = 0; i < N; i++) { let v = 0; for (let q = Math.max(0, i - n), e = Math.min(N - 1, i + n); q <= e; q++) v += l[q] * k[q - i + n]; s[i] = v * by; } p.soft = s; }
  }
  /** The photo's own skyline, column by column in the pixels of this step: where the second network's sky ends, moved to the strongest line close by; and whether a house is below it. */
  private open: { y: Float32Array; house: Uint8Array } | null | undefined;
  private outline(): { y: Float32Array; house: Uint8Array } | null {
    if (this.open !== undefined) return this.open;
    const { w, h, gx, gy } = this, s = this.shows; if (!s) return (this.open = null);
    const n = s.w * s.h, [sky, house] = [0, 1].map((k) => resize(s.map.slice(k * n, (k + 1) * n), s.w, s.h, w, h)), y = new Float32Array(w).fill(NaN), under = new Uint8Array(w), wide = Math.ceil((1.2 * w) / s.w);
    for (let x = 0; x < w; x++) {
      if (sky[x + 2 * w] < 0.5) continue; let v = 2; while (v < h && sky[v * w + x] >= 0.5) v++; if (v >= h - 2) continue;
      let best = 0, at = v; for (let q = Math.max(2, v - wide); q <= Math.min(h - 3, v + wide); q++) { const i = q * w + x, g = Math.hypot(gy[i], 0.5 * gx[i]) * Math.exp(-0.5 * ((q - v) / (wide * 0.5)) ** 2); if (g > best) { best = g; at = q; } }
      y[x] = best > 12 ? at : v; let b = 0; for (const o of [0.6, 1, 1.5]) b += house[Math.min(h - 1, Math.round(at + o * wide)) * w + x]; under[x] = b > 1.6 ? 1 : 0;
    }
    return (this.open = { y, house: under });
  }
  /** Maps know the heights of houses badly, and the photo knows them well where a roof stands against the sky. Every house that does is made as high as the photo has it, seen from here.
   *  Answers by how many pixels of a thousand their skyline was off in the middle, before. */
  roofs(c: Eight, moved: Map<number, Moved>, turns = 3): number {
    const o = this.outline(), { w, h } = this, A = new Float64Array(3), B = new Float64Array(3); let first = NaN; if (!o) return first;
    for (let t = 0; t < turns; t++) {
      const r = rotation(c[3], c[4], c[5]), { depth, part } = this.draw.survey([c[0], c[1], c[2]], r, c[6], w, h, moved), all = new Map<number, number[]>(), off: number[] = [];
      for (let x = 2; x < w - 2; x += 2) {
        if (!(o.y[x] > 3)) continue; let y = 0; while (y < h && depth[y * w + x] === Infinity) y++; if (y < 1 || y >= h) continue;
        const i = y * w + x, id = part[i], d = depth[i], by = o.y[x] - y; if (id < 0) continue; if (o.house[x]) off.push(Math.abs(by));
        if (!o.house[x] && by < 0) continue; // a tree above a roof says nothing; open sky where the roof should be does
        const a = (x + 0.5 - w / 2) / c[6], b = (h / 2 - y) / c[6], P = [c[0] + d * (r[0] * a + r[1] * b - r[2]), c[1] + d * (r[3] * a + r[4] * b - r[5]), c[2] + d * (r[6] * a + r[7] * b - r[8])];
        if (!this.put(c, r, P, A) || !this.put(c, r, [P[0], P[1] + 1, P[2]], B)) continue; const per = B[1] - A[1]; if (per > -0.3) continue;
        const l = all.get(id); if (l) l.push(by / per); else all.set(id, [by / per]);
      }
      if (!t) first = off.length < 12 ? NaN : (off.sort((a, b) => a - b)[off.length >> 1] * 1000) / LONG;
      for (const [id, l] of all) {
        if (l.length < 5) continue; l.sort((a, b) => a - b); const [foot, roof] = this.draw.spans(Math.floor(id / 1e7), id % 1e7), was = moved.get(id) ?? { part: id, x: 0, z: 0, roof: 0 }, tall = roof - foot, up = Math.max(-0.7 * tall, Math.min(1.2 * tall + 4, was.roof + l[l.length >> 1]));
        if (tall + up > 2) moved.set(id, { ...was, roof: up });
      }
    }
    return first;
  }
  /** Tests leave some of the houses out, to see whether those come to lie on their lines as well. */
  only: ((part: number) => boolean) | null = null; how = { power: 1.5, near: 0.02, share: 0.5, off: 5, jump: 0.2, floor: 0.15, flat: 0.5, wide: 6, eye: 0.7, spread: 2.5, deep: 1.5, keep: 1, sigmas: [5, 3, 1.5, 0.8] };
  /** How well it all fits, 0 to 1. Whoever fits well as a whole counts more than many that fit a little: a few wrong heights must not pull. */
  private fits(groups: { weight: number; list: Piece[]; part: number }[], c: Eight, moved: Map<number, Moved>): number {
    const r = rotation(c[3], c[4], c[5]), o = this.o, { power } = this.how; let sum = 0, all = 0;
    for (const g of groups) { const m = g.part < 0 ? undefined : moved.get(g.part); let s = 0; for (const p of g.list) if (this.off(p, c, r, m, o)) s += p.weight * this.under(p, o); const v = Math.pow(g.weight, this.how.share); all += v; sum += v * Math.pow(s / g.weight, power); }
    return all ? sum / all : 0;
  }
  private grouped(all: Piece[]): { weight: number; list: Piece[]; part: number }[] {
    const out = new Map<number, { weight: number; list: Piece[]; part: number }>(); let k = 0;
    for (const p of all) { if (this.only && p.part >= 0 && !this.only(p.part)) continue; const key = p.part < 0 ? -1 - Math.floor(k++ / 6) : p.part, g = out.get(key); if (g) { g.list.push(p); g.weight += p.weight; } else out.set(key, { weight: p.weight, list: [p], part: p.part }); }
    return [...out.values()];
  }
  private under(p: Piece, o: Float64Array): number { const m = ((o[0] + o[1]) / 2 + SIDE) / STEP, i = Math.floor(m), turned = Math.abs(o[0] - o[1]); if (i < 0 || i >= N - 1) return 0; return (p.soft[i] + (p.soft[i + 1] - p.soft[i]) * (m - i)) * (turned < 3 ? 1 : 3 / turned); }
  /** The share of the weight that has a line of the photo close by. */
  private lies(all: Piece[], c: Eight, moved: Map<number, Moved>): number {
    const r = rotation(c[3], c[4], c[5]), o = this.o; let sum = 0, on = 0;
    for (const p of all) { if (this.only && (p.part < 0 || this.only(p.part))) continue; if (!this.off(p, c, r, p.part < 0 ? undefined : moved.get(p.part), o)) continue; sum += p.weight; const m = Math.round(((o[0] + o[1]) / 2 + SIDE) / STEP); let top = 0, most = 0; for (let i = 0; i < N; i++) { const v = p.line[i]; if (Math.abs(i - m) <= 3 && v > top) top = v; if (Math.abs(i - m) <= 24 && v > most) most = v; } if (top > 0.12 && top > 0.75 * most) on += p.weight; }
    return sum ? on / sum : 0;
  }
  /** The whole step. `free` are the meters by which houses may be off the map, and their roofs. */
  settle(from: View, free: { spot: number; roof: number } | null = { spot: 0.8, roof: 2 }, given: Map<number, Moved> = new Map()): Settled {
    let c: Eight = Float64Array.from([...from, 0]); c[6] *= this.k; const start = c.slice(), moved = new Map(given), dim = 8;
    let all = this.reads(c, moved); const before = this.lies(all, c, moved); let score = 0, first = 0;
    // where what is seen stands, in the middle: a step forward goes with a longer lens
    const reach = (): number => { const r = rotation(c[3], c[4], c[5]), d = all.map((p) => [-((p.a[0] - c[0]) * r[2] + (p.a[1] - c[1]) * r[5] + (p.a[2] - c[2]) * r[8]), p.weight]).sort((a, b) => a[0] - b[0]); return Math.max(8, d[d.length >> 1]?.[0] ?? 100); };
    let seed = 5; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; }, normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    const camera = (sigma: number, wide: number, turns: number): void => {
      this.soften(all, sigma); const D = reach(), px = 1 / c[6] / RAD, base = c.slice(), groups = this.grouped(all);
      // steps that each move the picture by about as many pixels
      const metre = Math.min(4, (wide * D) / c[6]), full = (u: Float64Array): Eight => { const go = u[0] * metre * 3, side = u[1] * metre, k = 1 - Math.max(-1, Math.min(0.7, go / D)), a = base[3] * RAD, v = base.slice(); v[0] += go * Math.sin(a) + side * Math.cos(a); v[2] += -go * Math.cos(a) + side * Math.sin(a); v[1] += u[2] * Math.min(0.5, metre); v[3] += u[3] * wide * px - (side / D) / RAD; v[4] += u[4] * wide * px - (u[2] * Math.min(0.5, metre)) / D / RAD * 0; v[5] += (u[5] * wide) / this.half / RAD; v[6] *= k * Math.exp((u[6] * wide) / this.half); v[7] += (u[7] * wide) / this.half; return v; };
      const cost = (u: Float64Array): number => { const v = full(u); return -this.fits(groups, v, moved) + this.how.near * (((v[1] - start[1]) / this.how.eye) ** 2 + (v[7] / 0.05) ** 2 + ((v[0] - start[0]) ** 2 + (v[2] - start[2]) ** 2) / this.how.wide ** 2 + ((v[5] - start[5]) / 1.5) ** 2 + (Math.log(v[6] / start[6]) / 0.1) ** 2); };
      const cloud = this.cloud(dim, 0.7, 20, normal); let best = new Float64Array(dim), low = cost(best);
      for (let t = 0; t < turns; t++) { const x = cloud.ask(), y = x.map(cost); y.forEach((v, i) => { if (v < low) { low = v; best = x[i]; } }); cloud.tell(x, y); }
      c = full(best); score = -low;
    };
    const houses = (sigma: number): void => {
      if (!free) return; this.soften(all, sigma); const r = rotation(c[3], c[4], c[5]), o = this.o, groups = new Map<number, Piece[]>(); for (const p of all) if (p.part >= 0) { const g = groups.get(p.part); if (g) g.push(p); else groups.set(p.part, [p]); }
      for (const [part, list] of groups) {
        const was = moved.get(part) ?? { part, x: 0, z: 0, roof: 0 }, high = this.draw.spans(Math.floor(part / 1e7), part % 1e7), tall = Math.max(free.roof, 0.03 * (high[1] - high[0]));
        const good = (m: Moved) => { let s = 0; for (const p of list) if (this.off(p, c, r, m, o)) s += p.weight * this.under(p, o); return s - 0.9 * ((m.x * m.x + m.z * m.z) / free.spot ** 2 + ((m.roof - (given.get(part)?.roof ?? 0)) / tall) ** 2); };
        let best = was, top = good(was); for (const by of [1, 0.5, 0.25, 0.12]) for (let turn = 0; turn < 6; turn++) { const old = top; for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, 0, 2.5], [0, 0, -2.5]]) { const m = { part, x: best.x + i * by * free.spot, z: best.z + j * by * free.spot, roof: best.roof + k * by * tall }; if (Math.hypot(m.x, m.z) > 2.5 * free.spot || Math.abs(m.roof) > 2.5 * tall) continue; const v = good(m); if (v > top + 1e-4) { top = v; best = m; } } if (top === old) break; }
        if (best.x || best.z || best.roof) moved.set(part, best);
      }
    };
    // From one start it stays in the nearest hollow, half of the time. So it sets out from several spots round it, each with the turn and lens that keep the middle of the picture in place.
    const { spread, keep, sigmas } = this.how, base = c, read = all, D0 = reach(), tries: { c: Eight; score: number }[] = [];
    for (const [go, side] of spread ? [[0, 0], [1, 0], [-1, 0]] : [[0, 0]]) {
      const f = Math.max(-0.5 * D0, Math.min(0.5 * D0, go * spread * this.how.deep)), l = side * Math.min(spread, D0 * 0.3), a = base[3] * RAD; c = base.slice(); all = read; c[0] += f * Math.sin(a) + l * Math.cos(a); c[2] += -f * Math.cos(a) + l * Math.sin(a); c[3] -= l / D0 / RAD; c[6] *= 1 - f / D0;
      if (go || side) all = this.reads(c, moved); camera(sigmas[0], sigmas[0] * 1.6, 25); all = this.reads(c, moved); camera(sigmas[1], sigmas[1] * 1.6, 15); tries.push({ c, score });
    }
    tries.sort((p, q) => q.score - p.score); const ends: { c: Eight; score: number; all: Piece[] }[] = [];
    for (const t of tries) { if (ends.length >= keep) break; c = t.c; all = this.reads(c, moved); camera(sigmas[2], sigmas[2] * 1.6, 25); all = this.reads(c, moved); camera(sigmas[3], sigmas[3] * 1.6, 25); ends.push({ c, score, all }); }
    ends.sort((p, q) => q.score - p.score); ({ c, score, all } = ends[0]); first = score; const after = this.lies(all, c, moved);
    if (free) for (const s of [2.5, 1.2, 0.8]) { houses(s); camera(s, s * 1.5, 20); all = this.reads(c, moved); }
    const out = Array.from(c) as unknown as View & number[], bend = c[7]; out.length = 7; out[6] = c[6] / this.k;
    return { view: out as View, bend, moved: [...moved.values()], lies: [before, after, this.lies(all, c, moved)], pieces: all.length, score: [first, score] };
  }
  private cloud(n: number, sigma: number, size: number, normal: () => number) {
    // a plain cloud that keeps the best half and shapes itself after it, one number at a time and all together
    let mean = new Float64Array(n), L = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? sigma : 0))), C = L.map((r, i) => r.map((_, j) => (i === j ? sigma * sigma : 0)));
    return { ask: () => Array.from({ length: size }, () => { const z = Array.from({ length: n }, normal), x = new Float64Array(n); for (let i = 0; i < n; i++) { let s = mean[i]; for (let j = 0; j <= i; j++) s += L[i][j] * z[j]; x[i] = s; } return x; }),
      tell: (x: Float64Array[], cost: number[]) => {
        const order = cost.map((_, i) => i).sort((a, b) => cost[a] - cost[b]).slice(0, Math.round(size * 0.35)), was = mean; mean = new Float64Array(n); order.forEach((k) => { for (let i = 0; i < n; i++) mean[i] += x[k][i] / order.length; });
        const moved = mean.map((v, i) => v - was[i]), rate = 0.35; C = C.map((row, i) => row.map((v, j) => { let s = 0; for (const k of order) s += ((x[k][i] - was[i]) * (x[k][j] - was[j])) / order.length; return (1 - rate) * v + rate * (s + moved[i] * moved[j]) * 1.0; }));
        for (let i = 0; i < n; i++) C[i][i] += 1e-7;
        for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = C[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(1e-10, s)) : s / L[j][j]; }
      } };
  }
}
