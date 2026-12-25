// THE WEATHER OF ANY PLACE AND HOUR SINCE 1940, read by whoever wants it from the public archive itself: no server of ours, no key, no
// daily allowance. Open-Meteo keeps the whole Earth's hourly record (ECMWF's ERA5, and for the last days its forecast model) in open files on
// Amazon, some gigabytes each, cut into small blocks of six neighbouring places and a few weeks. A file says at its end how it is
// laid out, and before that where each block lies, so that three short reads fetch one place's weeks of one quantity: about four kilobytes.
//
// The numbers in a block are whole ones, each written as the difference from the one before it and from the place next to it, 128 at
// a time in as few bits as most of them need, with the few that need more put beside them. `numbers` takes that apart.
//
// photocopy/sources/archive.py is the same reader for the builder. Nothing here knows the page: it runs in node too.

import { moved } from './sources';

const HOST = 'https://openmeteo.s3.amazonaws.com/data/';
export const HOUR = 3600000;
/** Hours in the archive's running files; before those a file holds a year. */
const RUN = 504;

export interface Model {
  id: string;
  /** which block-row a place is in, and which of the places in it: row, column */
  at(lat: number, lon: number): [number, number];
  /** hours in one of its files */
  run: number;
}
/** A plain grid of so many steps to a degree, from the south pole and the date line on. */
const grid = (id: string, per: number, wide = 360 * per, run = RUN): Model => ({ id, run, at: (lat, lon) => [Math.round((lat + 90) * per), Math.round((lon + 180) * per) % wide] });

export const ERA5 = grid('copernicus_era5', 4), LAND = grid('copernicus_era5_land', 10);
/** Haze, dust and smoke, since August 2022. */
export const CAMS = grid('cams_global', 2.5, 900, 217);
/** The model of the last days and the next: about 9 km, its rows shorter toward the poles, all of them one after another. */
export const IFS: Model = {
  id: 'ecmwf_ifs', run: RUN,
  at(lat, lon) {
    // 2560 rows, the first a little south of the north pole with 20 points, each of the next with four more as far as the equator
    const N = 1280, j = Math.min(2 * N - 1, Math.max(0, Math.round((90 - lat) / (180 / (2 * N + 0.5)) - 0.75))), k = Math.min(j, 2 * N - 1 - j), many = 20 + 4 * k;
    const before = j < N ? 2 * j * j + 18 * j : 4 * N * (N + 9) - (2 * (2 * N - j) ** 2 + 18 * (2 * N - j));
    return [0, before + (Math.round((((lon % 360) + 360) % 360) / (360 / many)) % many)];
  },
};

interface File { url: string; scale: number; dims: number[]; cut: number[]; index: number; /** bytes to 64 places of the index */ step: number }

/** Bytes `from` to `from + n` of a file; null where there is no such file. */
async function piece(url: string, from: number, n: number): Promise<{ bytes: Uint8Array; whole: number } | null> {
  const at = await moved(url);
  for (let go = 0; ; go++) {
    try {
      const r = await fetch(at, { headers: { Range: from < 0 ? `bytes=${from}` : `bytes=${from}-${from + n - 1}` }, ...(go ? { cache: 'no-store' as const } : {}) });
      if (r.status === 404 || r.status === 403) return null;
      if (r.status !== 206) throw new Error(`${url}: ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer()), [, first, last, whole] = /(\d+)-(\d+)\/(\d+)/.exec(r.headers.get('content-range') ?? '') ?? [];
      // Chrome's own store sometimes hands over only part of a piece, without a word
      if (last && bytes.length !== +last - +first + 1) throw new Error(`${url}: ${bytes.length} bytes of ${+last - +first + 1}`);
      return { bytes, whole: Number(whole) };
    } catch (e) {
      if (go === 2) throw e;
      await new Promise((ok) => setTimeout(ok, 300 * 3 ** go));
    }
  }
}

const opened = new Map<string, Promise<File | null>>();
/** What a file says of itself at its end. */
function open(url: string): Promise<File | null> {
  let f = opened.get(url);
  if (!f) {
    opened.set(url, (f = (async () => {
      const end = await piece(url, -144, 144);
      if (!end) return null;
      const b = end.bytes, v = new DataView(b.buffer, b.byteOffset, b.length), t = b.length - 24, u = (o: number): number => Number(v.getBigUint64(o, true));
      if (b[t] !== 0x4f || b[t + 1] !== 0x4d || b[t + 2] !== 3) throw new Error(`${url} is not laid out as expected`);
      const o = u(t + 8) - (end.whole - b.length), kids = v.getUint32(o + 4, true), n = u(o + 24), p = o + 40 + 16 * kids;
      if (o < 0 || v.getUint8(o) !== 20 || v.getUint8(o + 1) !== 0) throw new Error(`${url} is packed in a way that is not known here`);
      const dims = Array.from({ length: n }, (_, i) => u(p + 8 * i)), cut = Array.from({ length: n }, (_, i) => u(p + 8 * (n + i)));
      const blocks = dims.reduce((a, d, i) => a * Math.ceil(d / cut[i]), 1);
      return { url, scale: v.getFloat32(o + 32, true), dims, cut, index: u(o + 16), step: u(o + 8) / Math.ceil((blocks + 1) / 64) };
    })()));
    f.catch(() => opened.delete(url));
  }
  return f;
}

/** Hours `from` to `to` of one place in one file, as numbers; NaN where nothing is known. */
async function row(f: File, y: number, x: number, from: number, to: number): Promise<Float32Array> {
  const [, nx, nt] = f.dims, [, cx, ct] = f.cut, across = Math.ceil(nx / cx), along = Math.ceil(nt / ct), a = Math.floor(from / ct), z = Math.min(along, Math.ceil(to / ct));
  const first = (y * across + Math.floor(x / cx)) * along + a, many = z - a;
  // where the blocks begin, 64 to a piece of the index
  const g = Math.floor(first / 64), h = Math.floor((first + many) / 64), blocks = f.dims.reduce((s, d, i) => s * Math.ceil(d / f.cut[i]), 1) + 1;
  const list = await piece(f.url, f.index + g * f.step, (h - g + 1) * f.step), ends: number[] = [];
  for (let i = g; i <= h; i++) ends.push(...places(list!.bytes.subarray((i - g) * f.step, (i - g + 1) * f.step), Math.min(64, blocks - i * 64)));
  const at = ends.slice(first - g * 64, first - g * 64 + many + 1), data = (await piece(f.url, at[0], at[many] - at[0]))!.bytes, out = new Float32Array(to - from).fill(NaN);
  const wide = Math.min(cx, nx - Math.floor(x / cx) * cx), own = x % cx;
  for (let k = 0; k < many; k++) {
    const t0 = (a + k) * ct, long = Math.min(ct, nt - t0), v = numbers(data.subarray(at[k] - at[0], at[k + 1] - at[0]), wide * long);
    for (let t = Math.max(from, t0); t < Math.min(to, t0 + long); t++) {
      let s = 0;
      for (let i = 0; i <= own; i++) s += v[i * long + t - t0];
      s = (s << 16) >> 16;
      if (s !== 32767) out[t - from] = s / f.scale;
    }
  }
  return out;
}

/** One quantity over one place, hour by hour from `ms` on; NaN where the archive has nothing. */
export async function series(m: Model, name: string, lat: number, lon: number, ms: number, hours: number): Promise<Float32Array> {
  const start = Math.floor(ms / HOUR), out = new Float32Array(hours).fill(NaN), [y, x] = m.at(lat, lon), jobs: Promise<void>[] = [];
  const take = async (file: string, zero: number, from: number, to: number): Promise<boolean> => {
    const f = await open(`${HOST}${m.id}/${name}/${file}.om`);
    if (!f) return false;
    const a = from - zero, z = Math.min(to - zero, f.dims[2]);
    if (z > a) out.set(await row(f, y, x, a, z), from - start);
    return true;
  };
  for (let h = start; h < start + hours;) {
    const run = Math.floor(h / m.run), year = new Date(h * HOUR).getUTCFullYear(), y0 = Date.UTC(year, 0, 1) / HOUR, h0 = h, end = Math.min(start + hours, (run + 1) * m.run, Date.UTC(year + 1, 0, 1) / HOUR);
    // (the older years were put together one after another, quantity by quantity; which are is found out by asking)
    const old = () => take(`year_${year}`, y0, h0, end), late = () => take(`chunk_${run}`, run * m.run, h0, end);
    jobs.push((year < 2022 ? old().then((ok) => ok || late()) : late().then((ok) => ok || old())).then(() => undefined));
    h = end;
  }
  await Promise.all(jobs);
  return out;
}

// ------------------------------------------------------------------------------------------------------------------ how it is packed

/** A number written with as many bytes after the first as it has ones at its head: three of them the high ones first, two or four the low ones first. */
function whole(b: Uint8Array, p: number): [value: number, next: number] {
  let n = 0;
  while (n < 5 && (b[p] >> (7 - n)) & 1) n++;
  if (n === 5) throw new Error('a longer number than any known here');
  let v = b[p] & ((1 << (7 - n)) - 1);
  for (let i = 1; i <= n; i++) v = v * 256 + b[p + (n & 1 ? i : n + 1 - i)];
  return [v, p + 1 + n];
}
/** The other way: most under 177 in one byte. */
function small(b: Uint8Array, p: number): [value: number, next: number] {
  const x = b[p];
  if (x < 177) return [x, p + 1];
  if (x < 241) return [((x - 177) << 8) + b[p + 1] + 177, p + 2];
  if (x < 249) return [((x - 241) << 16) + b[p + 1] + (b[p + 2] << 8) + 16561, p + 3];
  let v = 0;
  for (let i = x - 246; i > 0; i--) v = v * 256 + b[p + i];
  return [v, p + 1 + x - 246];
}
/** `n` numbers of `w` bits, one after another. */
function bits(b: Uint8Array, p: number, n: number, w: number, out: Float64Array): number {
  for (let i = 0, at = p * 8; i < n; i++, at += w) {
    let v = 0;
    for (let got = 0; got < w;) { const o = (at + got) & 7, k = Math.min(8 - o, w - got); v += ((b[(at + got) >> 3] >> o) & ((1 << k) - 1)) * 2 ** got; got += k; }
    out[i] = v;
  }
  return p + Math.ceil((n * w) / 8);
}
/** 128 of them, dealt out in turn to eight columns of sixteen bits. */
function columns(b: Uint8Array, p: number, w: number, out: Float64Array): number {
  for (let i = 0; i < 128; i++) {
    const c = i & 7, at = (i >> 3) * w, j = at >> 4, o = at & 15, q = p + 2 * (j * 8 + c);
    let v = (b[q] | (b[q + 1] << 8)) >> o;
    if (o + w > 16) v |= (b[q + 16] | (b[q + 17] << 8)) << (16 - o);
    out[i] = v & ((1 << w) - 1);
  }
  return p + 16 * w;
}
const spare = new Float64Array(128);
/** The next `n` numbers, 128 at most, and where they end. `size`: how many bytes one takes that is not packed. */
function block(b: Uint8Array, p: number, n: number, broad: boolean, size: number, out: Float64Array): number {
  const head = b[p++], kind = head >> 6, w = head & 63, plain = (q: number): number => (broad ? columns(b, q, w, out) : bits(b, q, n, w, out));
  if (kind === 0) return plain(p);
  if (kind === 3) { let v = 0; const k = Math.ceil(w / 8); for (let i = k - 1; i >= 0; i--) v = v * 256 + b[p + i]; out.fill(v % 2 ** w, 0, n); return p + k; }
  const more = b[p++];
  if (kind === 2) { // which of them need more bits, a bit for each; then those bits; then all the rest
    const mask = p, at: number[] = [];
    p += Math.ceil(n / 8);
    for (let i = 0; i < n; i++) if ((b[mask + (i >> 3)] >> (i & 7)) & 1) at.push(i);
    p = plain(bits(b, p, at.length, more, spare));
    at.forEach((i, k) => { out[i] += spare[k] * 2 ** w; });
    return p;
  }
  p = plain(p);
  const add: number[] = [];
  if (more && b[p] === 255) { // packing would not have made these smaller, so they stand as they are
    p++;
    for (let i = 0; i < more; i++, p += size) { let v = 0; for (let k = size - 1; k >= 0; k--) v = v * 256 + b[p + k]; add.push(v); }
  } else for (let i = 0; i < more; i++) { const [v, q] = small(b, p); add.push(v); p = q; }
  for (let i = 0; i < more; i++) out[b[p + i]] += add[i] * 2 ** w;
  return p + more;
}
/** Where `n` blocks begin: only ever upward. */
function places(b: Uint8Array, n: number): number[] {
  const buf = new Float64Array(128), out: number[] = [];
  let [s, p] = whole(b, 0);
  out.push(s);
  for (n--; n > 0; n -= 128) { const k = Math.min(n, 128); p = block(b, p, k, false, 8, buf); for (let i = 0; i < k; i++) out.push((s += buf[i])); }
  return out;
}
/** `n` whole numbers of sixteen bits, up and down. */
export function numbers(b: Uint8Array, n: number): Int32Array {
  const buf = new Float64Array(128), out = new Int32Array(n);
  let [s, p] = whole(b, 0), o = 0;
  out[o++] = s = (s << 16) >> 16;
  while (o < n) { const k = Math.min(n - o, 128); p = block(b, p, k, k === 128, 2, buf); for (let i = 0; i < k; i++) { const z = buf[i]; s += (z >> 1) ^ -(z & 1); out[o++] = s = (s << 16) >> 16; } }
  return out;
}
