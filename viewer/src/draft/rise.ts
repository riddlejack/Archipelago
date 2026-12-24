// HOW HIGH HOUSES WERE MEASURED TO STAND where the map does not say: Google's Open Buildings 2.5D Temporal Dataset, a picture of heights read
// off Sentinel-2 for Africa, South and South-East Asia and Latin America. It lies in a public bucket in squares of 12.5 km, each kept at
// several sizes, so that a page can ask for the few hundred kilobytes it needs. photocopy/rise.py wrote down which square lies where.
import type { Frame } from './frame';
import type { Shape } from './plot';
import { piece } from './pmtiles';
import { fill } from './roads-field';
import { utm } from './sat';

const FROM = 'https://storage.googleapis.com/download/storage/v1/b/open-buildings-temporal-data/o/', DAY = '2023_06_30', SIDE = 12500, TALL = 200_000, ROW = 20;
/** metres to a point of the size that is read, and the points a side of one of its blocks */
const CELL = 4, BLOCK = 512, BAND = 1;
let index: Promise<Record<string, number>> | null = null;

interface Square { x: number; y: number; url: string }
interface Level { across: number; at: number[]; size: number[] }

/** The squares that touch a box of a zone's grid. */
async function squares(data: string, epsg: number, [x0, x1, y0, y1]: number[]): Promise<Square[]> {
  index ??= fetch(`${data}tall/rise/index.json`).then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {})).catch(() => ({}));
  const all = await index, out: Square[] = [];
  for (const k of new Set([Math.floor(y0 / TALL), Math.floor(y1 / TALL)])) {
    if (!all[`${epsg}_${k}`]) continue;
    const r = await fetch(`${data}tall/rise/${epsg}_${k}.bin`);
    if (!r.ok) continue;
    const v = new DataView(await r.arrayBuffer());
    for (let o = 0; o + ROW <= v.byteLength; o += ROW) {
      const x = v.getInt32(o, true), y = v.getInt32(o + 4, true);
      if (x >= x1 || x + SIDE <= x0 || y - SIDE >= y1 || y <= y0) continue;
      const cell = v.getUint32(o + 8, true).toString(16).padStart(8, '0').replace(/0+$/, ''), name = btoa(String.fromCharCode(...new Uint8Array(v.buffer, o + 12, 8))).replaceAll('+', '-').replaceAll('/', '_').replace('=', '');
      out.push({ x, y, url: `${FROM}${encodeURIComponent(`v1/geotiffs/${cell}_${DAY}/tile_${name}.tif`)}?alt=media` }); // (a square lies there once for each cell of the globe it touches, filled only within that cell)
    }
  }
  return out;
}

/** Where the blocks of the size with four metres to a point lie in the file. */
async function level(url: string): Promise<Level> {
  const b = await piece(url, 0, 65536), d = new DataView(b);
  if (d.getUint16(0, true) !== 0x4949 || d.getUint16(2, true) !== 42) throw new Error('not a picture this can read');
  for (let o = d.getUint32(4, true); o && o + 2 < b.byteLength;) {
    const n = d.getUint16(o, true), tag = new Map<number, [number, number, number]>();
    for (let i = 0; i < n; i++) { const q = o + 2 + i * 12, type = d.getUint16(q + 2, true); tag.set(d.getUint16(q, true), [type, d.getUint32(q + 4, true), type === 3 ? d.getUint16(q + 8, true) : d.getUint32(q + 8, true)]); }
    const one = (t: number): number => tag.get(t)?.[2] ?? 0;
    if (one(256) === SIDE / CELL) {
      // floats packed by deflate with the bytes of a row sorted by weight, each kind of number in blocks of its own
      if (one(259) !== 8 || one(317) !== 3 || one(322) !== BLOCK || one(284) !== 2) throw new Error('packed in a way this does not know');
      const across = Math.ceil(one(256) / BLOCK), many = across * across, list = (t: number): number[] => Array.from({ length: many }, (_, k) => d.getUint32(one(t) + (BAND * many + k) * 4, true));
      return { across, at: list(324), size: list(325) };
    }
    o = d.getUint32(o + 2 + n * 12, true);
  }
  throw new Error('no size this can read');
}

async function block(url: string, l: Level, k: number): Promise<Float32Array | null> {
  if (l.size[k] < 6000) return null; // empty: outside its cell, or sea
  const raw = new Uint8Array(await new Response(new Blob([await piece(url, l.at[k], l.size[k])]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), out = new Float32Array(BLOCK * BLOCK), bits = new DataView(out.buffer), row = BLOCK * 4;
  for (let j = 0; j < BLOCK; j++) {
    const o = j * row;
    for (let i = 1; i < row; i++) raw[o + i] += raw[o + i - 1];
    for (let i = 0; i < BLOCK; i++) bits.setUint32((j * BLOCK + i) * 4, (raw[o + i] << 24) | (raw[o + BLOCK + i] << 16) | (raw[o + 2 * BLOCK + i] << 8) | raw[o + 3 * BLOCK + i], true);
  }
  return out;
}

export interface Risen { n: number; half: number; /** metres over the ground, 0 where no house was seen */ h: Float32Array }

/** The measured heights on a square round the spot; null where nobody measured. */
export async function risen(data: string, frame: Frame, half: number): Promise<Risen | null> {
  const { lat, lon } = frame;
  if (lat > 40 || lat < -60) return null;
  const zone = Math.min(60, Math.floor((lon + 180) / 6) + 1), n = Math.round((2 * half) / CELL), K = 8, E = new Float64Array((K + 1) ** 2), N = new Float64Array((K + 1) ** 2);
  for (let b = 0, o = 0; b <= K; b++) for (let a = 0; a <= K; a++, o++) [E[o], N[o]] = utm(zone, lat < 0, ...frame.spot(-half + (2 * half * a) / K, -half + (2 * half * b) / K));
  const box = [Math.min(...E), Math.max(...E), Math.min(...N), Math.max(...N)], found = await squares(data, (lat < 0 ? 32700 : 32600) + zone, box);
  if (!found.length) return null;
  const held = await Promise.all(found.map(async (s) => {
    const l = await level(s.url), got = new Map<number, Float32Array>(), side = BLOCK * CELL, last = l.across - 1, jobs: Promise<void>[] = [];
    for (let b = Math.max(0, Math.floor((s.y - box[3]) / side)); b <= Math.min(last, Math.floor((s.y - box[2]) / side)); b++) for (let a = Math.max(0, Math.floor((box[0] - s.x) / side)); a <= Math.min(last, Math.floor((box[1] - s.x) / side)); a++) {
      const k = b * l.across + a;
      jobs.push(block(s.url, l, k).then((v) => { if (v) got.set(k, v); }));
    }
    await Promise.all(jobs);
    return { ...s, across: l.across, got };
  }));
  const h = new Float32Array(n * n);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const u = ((i + 0.5) / n) * K, v = ((j + 0.5) / n) * K, a = Math.floor(u), b = Math.floor(v), q = b * (K + 1) + a, r = q + K + 1, s = u - a, t = v - b;
    const e = (E[q] * (1 - s) + E[q + 1] * s) * (1 - t) + (E[r] * (1 - s) + E[r + 1] * s) * t, m = (N[q] * (1 - s) + N[q + 1] * s) * (1 - t) + (N[r] * (1 - s) + N[r + 1] * s) * t;
    for (const f of held) {
      const x = Math.floor((e - f.x) / CELL), y = Math.floor((f.y - m) / CELL);
      if (x < 0 || y < 0 || x >= SIDE / CELL || y >= SIDE / CELL) continue;
      const w = f.got.get(Math.floor(y / BLOCK) * f.across + Math.floor(x / BLOCK))?.[(y % BLOCK) * BLOCK + (x % BLOCK)] ?? 0;
      if (w > 0 && w < 200) { h[o] = w; break; } // (-99 where there was no picture)
    }
  }
  return { n, half, h };
}

/** Every house whose height the map leaves out is given the one that was measured over it. How many that were. */
export function measured(houses: Shape[], { n, half, h }: Risen): number {
  let many = 0;
  const over: number[] = [], cell = (2 * half) / n;
  for (const { p, props } of houses) {
    if (!p[0] || Number(props.height) > 0 || Number(props.num_floors) > 0 || props.has_parts) continue;
    over.length = 0;
    fill(p, half, n, (j, a, b) => { for (let i = a; i <= b; i++) if (h[j * n + i] > 0) over.push(h[j * n + i]); });
    if (!over.length) { // smaller than a point
      let x = 0, z = 0;
      for (let i = 0; i < p[0].length; i += 2) { x += (2 * p[0][i]) / p[0].length; z += (2 * p[0][i + 1]) / p[0].length; }
      const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell);
      if (i < 0 || j < 0 || i >= n || j >= n || !(h[j * n + i] > 0)) continue;
      over.push(h[j * n + i]);
    }
    // (toward its edges a house's height runs out into the street's)
    const high = over.sort((a, b) => a - b)[Math.floor(over.length * 0.65)];
    if (high < 2.2) continue; // nothing stood there yet, or it stands under trees
    props.height = high; props['@measured'] = true;
    many++;
  }
  return many;
}
