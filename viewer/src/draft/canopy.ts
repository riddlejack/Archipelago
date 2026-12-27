// HOW TALL WHAT GROWS THERE IS, metre by metre, everywhere on Earth: the canopy height map that Meta and the World Resources Institute read from satellite pictures, out of a copy that a
// page may ask for pieces of. Its trees stand where they stand: by the ten-metre satellite alone a draft had as many as there are, and in the wrong places. photocopy/trees.py has the same sums.
import { merc, type Frame } from './frame';
import { piece } from './pmtiles';

/** (the same store as the heights lie in: pmtiles.ts shares its pieces out among that store's addresses) */
const FROM = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/tge-labs/meta-chm-v2/chm/';
export const CANOPY = { name: 'Canopy Height Maps v2, Meta and World Resources Institute, imagery © Vantor (CC BY 4.0), copy by Taylor Geospatial', url: 'https://source.coop/tge-labs/meta-chm-v2' };
/** The map comes in files of so many zooms, each of so many squares, each of so many points. */
const ZOOM = 10, SIDE = 32768, SQUARE = 512, ACROSS = SIDE / SQUARE;
/** All that a file says of its finest squares lies in its first bytes. */
const HEAD = 36_000;
/** Nothing lower is a tree, and nothing on land is as tall as the other. */
const LEAST = 2.6, MOST = 95;

/** `h`: whole metres, `n` points a side, row after row from the northwest, the first at `x`, `z`, the next one `wide` metres east of it and `deep` south. */
export interface Leaves { h: Uint8Array; n: number; x: number; z: number; wide: number; deep: number }

const heads = new Map<string, Promise<{ at: Uint32Array; size: Uint32Array } | null>>();
/** Where each of a file's finest squares lies in it. Null where the map has no such file: open sea and ice. */
function head(url: string): Promise<{ at: Uint32Array; size: Uint32Array } | null> {
  let p = heads.get(url);
  if (!p) {
    heads.set(url, (p = piece(url, 0, HEAD).then((b) => {
      const d = new DataView(b), first = d.getUint32(4, true), tag = new Map<number, [number, number]>();
      if (d.getUint16(0, true) !== 0x4949 || d.getUint16(2, true) !== 42) throw new Error('not a map this can read');
      for (let i = 0, n = d.getUint16(first, true); i < n; i++) { const q = first + 2 + i * 12, short = d.getUint16(q + 2, true) === 3; tag.set(d.getUint16(q, true), [d.getUint32(q + 4, true), short ? d.getUint16(q + 8, true) : d.getUint32(q + 8, true)]); }
      if (tag.get(256)?.[1] !== SIDE || tag.get(322)?.[1] !== SQUARE || tag.get(259)?.[1] !== 8 || (tag.get(317)?.[1] ?? 1) !== 1) throw new Error('laid out in another way');
      const list = (t: number): Uint32Array => { const [n, at] = tag.get(t)!; return Uint32Array.from({ length: n }, (_, i) => d.getUint32(at + i * 4, true)); };
      return { at: list(324), size: list(325) };
    })));
    p.catch(() => heads.delete(url));
  }
  return p;
}

/** What grows within `half` metres of the spot. */
export async function leaves(frame: Frame, half: number): Promise<Leaves | null> {
  const all = 2 ** ZOOM * SIDE, [u, v] = merc(frame.lat, frame.lon), px = u * all, py = v * all;
  if (py < half || py > all - half) return null;
  // (a point of it is as broad as the map stretches the Earth there; and where the frame has it, for the map takes the Earth for a ball)
  const [la, lo] = [frame.lat + (frame.lat > 0 ? -1e-3 : 1e-3), frame.lon + 1e-3], [a, b] = merc(la, lo), [x1, z1] = frame.plan(la, lo), wide = x1 / ((a - u) * all), deep = z1 / ((b - v) * all), r = Math.ceil(half / Math.min(wide, deep));
  const i0 = Math.floor(px) - r, j0 = Math.floor(py) - r, n = 2 * r, h = new Uint8Array(n * n), jobs: Promise<boolean>[] = [];
  for (let sj = Math.floor(j0 / SQUARE); sj * SQUARE < j0 + n; sj++) for (let si = Math.floor(i0 / SQUARE); si * SQUARE < i0 + n; si++) jobs.push((async () => {
    const wx = ((si % (ACROSS << ZOOM)) + (ACROSS << ZOOM)) % (ACROSS << ZOOM), fx = Math.floor(wx / ACROSS), fy = Math.floor(sj / ACROSS);
    let name = '';
    for (let k = ZOOM - 1; k >= 0; k--) name += ((fx >> k) & 1) | (((fy >> k) & 1) << 1);
    const url = `${FROM}${name}.tif`, f = await head(url).catch((e: Error) => { if (/: 40[34]$/.test(e.message)) return null; throw e; }), o = (sj % ACROSS) * ACROSS + (wx % ACROSS);
    if (!f?.size[o]) return false;
    const t = new Uint8Array(await new Response(new Blob([await piece(url, f.at[o], f.size[o])]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    const x0 = Math.max(i0, si * SQUARE), xe = Math.min(i0 + n, (si + 1) * SQUARE);
    for (let y = Math.max(j0, sj * SQUARE); y < Math.min(j0 + n, (sj + 1) * SQUARE); y++) { const s = (y - sj * SQUARE) * SQUARE - si * SQUARE; h.set(t.subarray(s + x0, s + xe), (y - j0) * n + x0 - i0); }
    return true;
  })());
  if (!(await Promise.all(jobs)).some(Boolean)) return null;
  return { h, n, x: (i0 + 0.5 - px) * wide, z: (j0 + 0.5 - py) * deep, wide, deep };
}

/** The tops of the canopy and the crown that each one owns: x, z, height, how far it reaches. `not`: where a house stands, whose roof the map may have taken for leaves. */
export function tops({ h, n, x: x0, z: z0, wide, deep }: Leaves, not: (x: number, z: number) => boolean): number[][] {
  const cell = Math.sqrt(wide * deep);
  const top = new Float32Array(n * n);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) if (h[o] > LEAST && h[o] < MOST && !not(x0 + i * wide, z0 + j * deep)) top[o] = h[o];
  // whole metres lie in steps: rounded off, every crown has one top
  const sig = Math.max(0.4, 0.55 / cell), R = Math.max(1, Math.ceil(sig * 3)), w = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sig * sig))), sum = w.reduce((a, b) => a + b, 0);
  let s = top;
  for (const step of [1, n]) {
    const to = new Float32Array(n * n);
    for (let j = R; j < n - R; j++) for (let i = R; i < n - R; i++) { const o = j * n + i; let a = 0; for (let k = -R; k <= R; k++) a += w[k + R] * s[o + k * step]; to[o] = a / sum; }
    s = to;
  }
  // a tall tree claims a wider neighbourhood
  const rings = [[7, 1.6], [14, 2.4], [24, 3.2], [99, 4.2]].map(([to, r]) => {
    const q = r / cell, at: number[] = [];
    for (let b = -Math.floor(q); b <= q; b++) for (let a = -Math.floor(q); a <= q; a++) if ((a || b) && a * a + b * b <= q * q) at.push(b * n + a);
    return { to, at };
  }), E = Math.ceil(4.2 / cell) + 1, own = new Int32Array(n * n).fill(-1), out: number[][] = [], ring: number[] = [];
  for (let j = E; j < n - E; j++) for (let i = E; i < n - E; i++) {
    const o = j * n + i, y = s[o];
    if (y <= LEAST) continue;
    if (rings.find((r) => y <= r.to)!.at.some((d) => s[o + d] > y || (s[o + d] === y && d < 0))) continue; // (of two as tall the first)
    let high = 0;
    for (const d of [0, 1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1]) high = Math.max(high, top[o + d]);
    own[o] = out.length; ring.push(o); out.push([x0 + i * wide, z0 + j * deep, high, 0]);
  }
  // each point under leaves is its nearest top's, up to nine metres off: they grow outward side by side
  const far = (9 / cell) ** 2, seat = Int32Array.from(ring), many = new Int32Array(out.length);
  for (let q = 0; q < ring.length; q++) {
    const o = ring[q], k = own[o], i = o % n, j = (o - i) / n;
    many[k]++;
    if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
    for (const d of [1, -1, n, -n]) {
      const p = o + d;
      if (own[p] >= 0 || top[p] <= LEAST * 0.7) continue;
      const pi = p % n, pj = (p - pi) / n;
      if ((pi - (seat[k] % n)) ** 2 + (pj - Math.floor(seat[k] / n)) ** 2 > far) continue;
      own[p] = k; ring.push(p);
    }
  }
  out.forEach((t, k) => { t[3] = Math.min(9, Math.sqrt((many[k] * cell * cell) / Math.PI)); });
  return out.filter((_, k) => many[k] * cell * cell > 1.2);
}
