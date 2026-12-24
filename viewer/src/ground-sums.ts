// What the ground is drawn from, worked out of its survey aside (aside.ts) for terrain.ts: the heights off the wire, how wrong each
// patch would be at each fineness, how high and low it goes, and which way each point faces.
import type { ColumnDoc } from './afar';

/** quads along a patch */
export const Q = 16;

interface Plot { half: number; cx: number; cz: number }
export interface GroundAsk {
  /** the heights as the file holds them (load.ts), from `min` to `max` */
  file: ArrayBuffer; min: number; max: number; n: number;
  cell: number; half: number; cx: number; cz: number;
  /** how much sky each point sees, as a picture */
  sky: ImageBitmap | null;
  /** where its rock was laid down, if that shows (afar.ts) */
  column: ColumnDoc | null;
  /** what the square `of` is made of, `n` a side, if its woods and houses are to be drawn as part of the ground (yonder.ts), and the nearer ring they rise from */
  woods: { classes: Uint8Array; n: number; of: Plot; inner: Plot } | null;
}
/** `top`: the heights it is drawn at, where they are not the ground's own */
export interface Ground { h: Float32Array<ArrayBuffer>; top: Float32Array<ArrayBuffer> | null; off: Float32Array[]; shows: Float32Array[]; spans: Float32Array[]; normal: Uint8Array<ArrayBuffer> }

export function ground(ask: GroundAsk): Ground {
  const h = heights(new Uint8Array(ask.file), ask.n, ask.min, ask.max), top = ask.woods ? roofed(h, ask, ask.woods) : null, [off, shows] = slips(top ?? h, ask.n, ask.cell);
  let sky: Uint8ClampedArray | null = null;
  if (ask.sky) {
    const c = new OffscreenCanvas(ask.n, ask.n), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(ask.sky, 0, 0, ask.n, ask.n); // (a draft's has half as many points)
    sky = g.getImageData(0, 0, ask.n, ask.n).data;
  }
  return { h, top, off, shows, spans: spans(top ?? h, ask.n), normal: normals(h, ask, sky) };
}

/** High bytes, then low, each row as steps from the point before. */
export function heights(b: Uint8Array, n: number, min: number, max: number): Float32Array<ArrayBuffer> {
  const k = n * n, out = new Float32Array(k), s = (max - min) / 65535;
  for (let r = 0; r < n; r++) {
    let v = 0;
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      v = (v + (b[i] << 8) + b[k + i]) & 65535;
      out[i] = min + v * s;
    }
  }
  return out;
}

/** metres over the ground at which a ring's woods and towns are drawn (yonder.ts) */
export const CROWNS = 11, ROOFS = 8;
const FOREST = 2, PAVING = 4; // plant-ground.ts

/** The ground `h` as it is drawn: where woods and houses stand it is their crowns and roofs, rising from where the nearer ring `inner` ends. */
function roofed(h: Float32Array<ArrayBuffer>, { n, cell, half, cx, cz }: GroundAsk, { classes, n: m, of, inner }: NonNullable<GroundAsk['woods']>): Float32Array<ArrayBuffer> {
  const out = h.slice(), k = m / (of.half * 2), at = (v: number) => Math.min(m - 1, Math.max(0, Math.floor(v * k)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * cell - half + cx, z = (j + 0.5) * cell - half + cz, c = classes[at(z - of.cz + of.half) * m + at(x - of.cx + of.half)];
    const up = c === FOREST ? CROWNS : c === PAVING ? ROOFS : 0;
    if (up) out[j * n + i] += up * Math.min(1, Math.max(0, (Math.max(Math.abs(x - inner.cx), Math.abs(z - inner.cz)) - inner.half) / 200));
  }
  return out;
}

/** What to add to the height of a point at xz to have its height in the pile. */
export function layOf(column: ColumnDoc, x: number, z: number): number {
  const { n, half, cx, cz, metres } = column.lay, at = (q: number, c: number) => Math.min(n - 1.001, Math.max(0, ((q - c + half) / (2 * half)) * n - 0.5));
  const u = at(x, cx), v = at(z, cz), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
  return (metres[k] * (1 - a) + metres[k + 1] * a) * (1 - b) + (metres[k + n] * (1 - a) + metres[k + n + 1] * a) * b;
}

/** The most that is ever added or taken off, in metres: a byte holds shares of this. (Half a metre to a step held 64 m at most, and beside a fault the beds lie farther off: the number ran over,
 *  and a wall wore the colours of beds a hundred metres higher up.) */
export function reachOf(column: ColumnDoc): number {
  return column.lay.metres.reduce((a, m) => Math.max(a, Math.abs(m)), 63.5);
}

/** For every patch at every fineness, the lowest and the highest ground on it. */
function spans(h: Float32Array, n: number): Float32Array[] {
  const w0 = n / Q, first = new Float32Array(w0 * w0 * 2), out = [first];
  for (let b = 0; b < w0; b++) for (let a = 0; a < w0; a++) {
    let lo = Infinity, hi = -Infinity; // (half a cell over each side, as heightNode reads it)
    for (let j = Math.max(0, b * Q - 1); j <= Math.min(n - 1, b * Q + Q); j++) for (let i = Math.max(0, a * Q - 1); i <= Math.min(n - 1, a * Q + Q); i++) { const v = h[j * n + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    first[(b * w0 + a) * 2] = lo; first[(b * w0 + a) * 2 + 1] = hi;
  }
  for (let w = w0 / 2; w >= 1; w /= 2) {
    const g = new Float32Array(w * w * 2), f = out[out.length - 1];
    for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) {
      const of = [0, 1, w * 2, w * 2 + 1].map((q) => ((b * 2) * w * 2 + a * 2 + q) * 2);
      g[(b * w + a) * 2] = Math.min(...of.map((q) => f[q])); g[(b * w + a) * 2 + 1] = Math.max(...of.map((q) => f[q + 1]));
    }
    out.push(g);
  }
  return out;
}

/**
 * For every patch at every fineness, how far its ground is off the survey at worst, in metres: straight up, and square to the ground.
 * Each level has quads twice the size of the last.
 */
function slips(h: Float32Array, n: number, cell: number): [Float32Array[], Float32Array[]] {
  const out = [new Float32Array((n / Q) ** 2)], square = [new Float32Array((n / Q) ** 2)];
  for (let c = 2; c * Q <= n; c *= 2) {
    const w = n / (Q * c), g = new Float32Array(w * w), sq = new Float32Array(w * w), skip = Math.max(1, c / 4);
    for (let j = 0; j < n; j += skip) {
      const j0 = Math.floor(j / c) * c, j1 = Math.min(n - 1, j0 + c), v = (j - j0) / c, row = Math.floor(j / (Q * c)) * w;
      for (let i = 0; i < n; i += skip) {
        const i0 = Math.floor(i / c) * c, i1 = Math.min(n - 1, i0 + c), u = (i - i0) / c, k = row + Math.floor(i / (Q * c));
        const e = Math.abs((h[j0 * n + i0] * (1 - u) + h[j0 * n + i1] * u) * (1 - v) + (h[j1 * n + i0] * (1 - u) + h[j1 * n + i1] * u) * v - h[j * n + i]);
        if (e > g[k]) g[k] = e;
        if (e > sq[k]) {
          const q = j * n + i, gx = (h[i < n - 1 ? q + 1 : q] - h[i ? q - 1 : q]) / (2 * cell), gz = (h[j < n - 1 ? q + n : q] - h[j ? q - n : q]) / (2 * cell);
          const s = e / Math.sqrt(1 + gx * gx + gz * gz);
          if (s > sq[k]) sq[k] = s;
        }
      }
    }
    for (const [mine, all] of [[g, out], [sq, square]] as const) {
      const finer = all[all.length - 1];
      for (let k = 0; k < mine.length; k++) {
        const j = Math.floor(k / w) * 2, i = (k % w) * 2;
        mine[k] = Math.max(mine[k], finer[j * w * 2 + i], finer[j * w * 2 + i + 1], finer[(j + 1) * w * 2 + i], finer[(j + 1) * w * 2 + i + 1]);
      }
      all.push(mine);
    }
  }
  return [out, square];
}

/** x and z of the ground's normal, how much sky it sees, and where its rock was laid down (afar.ts). */
function normals(h: Float32Array, { n, cell, half, cx, cz, column }: GroundAsk, sky: Uint8ClampedArray | null): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n * n * 4), step = column ? 127 / reachOf(column) : 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const gx = (h[j * n + Math.min(n - 1, i + 1)] - h[j * n + Math.max(0, i - 1)]) / (2 * cell), gz = (h[Math.min(n - 1, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / (2 * cell);
    const l = 1 / Math.hypot(gx, 1, gz);
    out[k * 4] = 127.5 - gx * l * 127.5;
    out[k * 4 + 1] = 127.5 - gz * l * 127.5;
    out[k * 4 + 2] = sky ? sky[k * 4] : 255;
    out[k * 4 + 3] = column ? 128 + layOf(column, cx - half + (i + 0.5) * cell, cz - half + (j + 0.5) * cell) * step : 128;
  }
  return out;
}
