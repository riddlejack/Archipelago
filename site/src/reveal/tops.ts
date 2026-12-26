// HOW HIGH THE HOUSES ARE, read off the photo: most heights on the map are guesses, or floors that somebody counted times three meters. Once the camera is known, the line
// where a house ends against the sky tells its roof to the width of a pixel, and paper and copy are made that high. Only what is plain is taken: a house whose roof keeps the same
// height over most of its width, and not a tree, a spire or a crane before it.
import type { Frame } from '../../../viewer/src/draft/frame';
import type { Blocks, Paper } from '../../../viewer/src/draft/paper';
import type { Top } from '../../../viewer/src/draft/maker';
import { axes, focal, type Camera } from './view';

type Houses = Pick<Blocks, 'ring' | 'start' | 'foot' | 'roof'>;
/** So many lines of sight across the photo. */
const LOOKS = 240, FAR = 900, NEAR = 6;

/** `line`: the lowest row of the sky in every column of a photo of `w` by `h`; `leaf`: whether what stands right below it there is a tree. Per house that has to change: its number, and its new roof. */
export function roofs(line: ArrayLike<number>, w: number, h: number, c: Camera, b: Houses, leaf: (x: number, y: number) => boolean = () => false): Map<number, number> {
  const A = axes(c), f = focal(c.vfov, h), n = b.start.length - 1, said: number[][] = Array.from({ length: n }, () => []), most: number[][] = Array.from({ length: n }, () => []), out = new Map<number, number>();
  // (what lies all behind the camera is passed over)
  const some = Array.from({ length: n }, (_, i) => i).filter((i) => { for (let k = b.start[i]; k < b.start[i + 1]; k++) { const x = b.ring[2 * k] - c.x, z = b.ring[2 * k + 1] - c.z; if (A[6] * x + A[8] * z > 0 && Math.hypot(x, z) < FAR) return b.roof[i] > c.y; } return false; });
  for (let q = 0; q < LOOKS; q++) {
    const px = ((q + 0.5) * w) / LOOKS, y = line[Math.floor(px)];
    if (!(y > 2 && y < h - 3) || leaf(px, y)) continue;
    const u = (px - w / 2) / f, v = (h / 2 - y) / f, dx = A[6] + u * A[0] + v * A[3], dy = A[7] + u * A[1] + v * A[4], dz = A[8] + u * A[2] + v * A[5], l = Math.hypot(dx, dz), sx = dx / l, sz = dz / l, up = dy / l;
    if (up <= 0) continue;
    let best = -1, off = Infinity, high = 0;
    for (const i of some) {
      // where this line of sight comes to its wall
      let t = Infinity;
      for (let k = b.start[i], j = b.start[i + 1] - 1; k < b.start[i + 1]; j = k++) {
        const ax = b.ring[2 * j] - c.x, az = b.ring[2 * j + 1] - c.z, ex = b.ring[2 * k] - c.x - ax, ez = b.ring[2 * k + 1] - c.z - az, d = sx * ez - sz * ex;
        if (Math.abs(d) < 1e-9) continue;
        const s = (ax * ez - az * ex) / d, m = (ax * sz - az * sx) / d;
        if (s > 0 && m >= 0 && m <= 1 && s < t) t = s;
      }
      if (!(t > NEAR && t < FAR)) continue;
      const top = c.y + up * t, r = Math.abs(Math.log(Math.max(0.05, (top - b.foot[i]) / (b.roof[i] - b.foot[i]))));
      most[i].push(top);
      if (r < off) { off = r; best = i; high = top; }
    }
    if (best >= 0 && off < Math.log(1.8)) said[best].push(high);
  }
  for (const i of some) {
    const all = most[i].length, tall = b.roof[i] - b.foot[i], v = said[i].sort((p, q) => p - q), at = (l: number[], p: number): number => l[Math.min(l.length - 1, Math.floor(p * l.length))];
    if (all < 5 || tall < 2) continue;
    if (v.length >= Math.max(5, 0.45 * all) && at(v, 0.8) - at(v, 0.2) < Math.max(0.5, 0.08 * tall)) { out.set(i, at(v, 0.5)); continue; }
    // (the sky is seen where it should stand: it is lower than that)
    const m = most[i].sort((p, q) => p - q), over = at(m, 0.8);
    if (over < b.roof[i] - 0.06 * tall && over > b.foot[i] + 0.35 * tall && all >= 8) out.set(i, over);
  }
  for (const [i, y] of out) if (Math.abs(y - b.roof[i]) < 0.15) out.delete(i);
  return out;
}

/** So high over the ground a camera stands on something: a balcony, a window, a roof. */
export const UP = 6;
/** What a camera high up stands on, told as in `roofs`: the map's houses are solid, and the walls round a window or a balcony would hide what the photo shows. So hardly more than its
 *  foot is left: whoever leans on a windowsill sees nothing of the house. */
export function under(b: Houses, spots: { x: number; y: number; z: number }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const { x, y, z } of spots) for (let i = 0; i + 1 < b.start.length; i++) {
    if (y - b.foot[i] < UP || b.roof[i] < y - UP) continue; // (how high somebody stood is told to some meters, and what stands on a roof is on no map)
    let is = false, off = Infinity;
    for (let k = b.start[i], j = b.start[i + 1] - 1; k < b.start[i + 1]; j = k++) {
      const ax = b.ring[2 * j] - x, az = b.ring[2 * j + 1] - z, ex = b.ring[2 * k] - x - ax, ez = b.ring[2 * k + 1] - z - az, t = Math.max(0, Math.min(1, -(ax * ex + az * ez) / (ex * ex + ez * ez || 1)));
      off = Math.min(off, Math.hypot(ax + t * ex, az + t * ez));
      if (az > 0 !== az + ez > 0 && ax - (az * ex) / ez > 0) is = !is;
    }
    if (is || off < 10) out.set(i, Math.min(out.get(i) ?? Infinity, b.foot[i] + 3));
  }
  return out;
}

/** The same with the photo itself: the edge of the sky is moved to the sharpest step in brightness close by, and leaves are told by their color. */
export function tops(picture: HTMLImageElement, line: Float32Array, c: Camera, b: Houses, place: (x: number, z: number) => { lat: number; lon: number }): Top[] {
  const k = Math.min(1, 1600 / Math.max(picture.naturalWidth, picture.naturalHeight)), w = Math.round(picture.naturalWidth * k), h = Math.round(picture.naturalHeight * k), canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return [];
  g.drawImage(picture, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, W = line.length, H = W / (w / h), reach = Math.ceil(0.008 * h), row = new Float32Array(w).fill(NaN);
  const lum = (x: number, y: number): number => { const o = 4 * (y * w + x); return 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]; };
  for (let x = 1; x < w - 1; x++) {
    const y0 = Math.round((line[Math.floor((x * W) / w)] * h) / H);
    if (!(y0 >= 0)) continue;
    let best = 6, at = y0;
    for (let y = Math.max(2, y0 - reach); y <= Math.min(h - 3, y0 + reach); y++) { let s = 0; for (let d = -1; d < 2; d++) s += Math.abs(lum(x + d, y - 1) + lum(x + d, y - 2) - lum(x + d, y + 1) - lum(x + d, y)) / 6; if (s > best) { best = s; at = y; } }
    row[x] = at;
  }
  const leaf = (x: number, y: number): boolean => { let n = 0; for (let j = 2; j < 10; j++) { const o = 4 * (Math.min(h - 1, Math.round(y) + j) * w + Math.floor(x)); if (px[o + 1] > 1.06 * px[o] && px[o + 1] > 1.15 * px[o + 2]) n++; } return n > 3; };
  const found = roofs(row, w, h, c, b, leaf);
  console.debug('roofs from the photo:', found.size, JSON.stringify([...found].slice(0, 12).map(([i, y]) => [+(b.roof[i] - b.foot[i]).toFixed(1), +(y - b.foot[i]).toFixed(1)])));
  return told(found, b, place);
}
/** New roofs as the makers of paper and copy take them. */
export function told(found: Map<number, number>, b: Houses, place: (x: number, z: number) => { lat: number; lon: number }, moved?: Map<number, [number, number]>): Top[] {
  return [...found].map(([i, y]) => {
    const ring = b.ring.subarray(2 * b.start[i], 2 * b.start[i + 1]);
    let area = 0;
    for (let k = 0, j = ring.length - 2; k < ring.length; j = k, k += 2) area += (ring[j] * ring[k + 1] - ring[k] * ring[j + 1]) / 2;
    return { ...place(ring[0], ring[1]), area: Math.abs(area), high: y - b.foot[i], was: b.roof[i] - b.foot[i], ...(moved?.has(i) ? { move: moved.get(i)! } : {}) };
  });
}

/** One house of the paper, moved and with another roof: `i` is its number. */
export function bend(b: Blocks, i: number, dx: number, dz: number, roof: number): void {
  const { ring, start, from, index, position } = b, up = roof - b.roof[i];
  let first = Infinity, last = -1;
  for (let k = from[i]; k < from[i + 1]; k++) { first = Math.min(first, index[k]); last = Math.max(last, index[k]); }
  for (let v = first; v <= last; v++) { position[3 * v] += dx; position[3 * v + 2] += dz; if (v & 1) position[3 * v + 1] += up; }
  for (let k = start[i]; k < start[i + 1]; k++) { ring[2 * k] += dx; ring[2 * k + 1] += dz; }
  b.roof[i] = roof;
}
/** A paper that was made before the photo had been read, with what the photo shows of its houses. */
export function lifted(p: Paper, all: Top[], frame: Frame): Paper {
  const again = (b?: Blocks): Blocks | undefined => {
    if (!b || !all.length) return b;
    const own: Blocks = { ...b, position: b.position.slice(), ring: b.ring.slice(), roof: b.roof.slice() };
    for (const t of all) {
      const [x, z] = frame.plan(t.lat, t.lon);
      for (let i = 0; i < b.foot.length; i++) {
        if (Math.abs(b.ring[2 * b.start[i]] - x) > 1 || Math.abs(b.ring[2 * b.start[i] + 1] - z) > 1) continue;
        const [{ area }] = told(new Map([[i, 0]]), b, () => ({ lat: 0, lon: 0 }));
        if (Math.abs(area / t.area - 1) > 0.02) continue;
        bend(own, i, t.move?.[0] ?? 0, t.move?.[1] ?? 0, b.foot[i] + t.high);
        break;
      }
    }
    return own;
  };
  return { ...p, ...(p.houses ? { houses: again(p.houses) } : {}), ...(p.far ? { far: again(p.far) } : {}) };
}
