// HEIGHTS OF A DRAFT: open surveys gathered by Mapterhorn (mapterhorn.com), a point every metre where a country has flown its land by laser and
// every thirty elsewhere, laid on the draft's four squares. Where they can't be had, the coarser terrain tiles on AWS.
import { drop, merc, type Frame } from './frame';
import { Missing, bytes } from '../ask';
import { spiky, whole } from './raster';
import { RINGS, pm, type Land } from './plot';

const MAPTERHORN = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/';
const AWS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
/** the zoom each square would like: about its own cell to a pixel, in the latitudes where people live */
const WANT = [16, 13, 10, 8];
const PX = 512;

/** The two near squares, for whoever can use them before the wide ones have come. */
export type Close = { lands: Land[]; up: number };
export interface Heights { lands: Land[]; /** metres of the spot above the sea */ up: number; /** metres between the survey's points at the spot */ native: number }

/** A picture's points as they were written, no colours changed.
 *  Read off a canvas each of them stood in line behind whatever the page was drawing, for a canvas asks the card's own program even where it is told that it
 *  will be read: 57 tiles of 3 ms took 6 s while the globe turned (Chrome, no card, 2026-12-24). A decoder of its own gives the same points without asking. */
export async function pixels(b: ArrayBuffer, type: string): Promise<ImageData> {
  if (typeof ImageDecoder !== 'undefined') try {
    const d = new ImageDecoder({ data: b.slice(0), type, colorSpaceConversion: 'none' }), { image: f } = await d.decode(), blue = f.format?.startsWith('BGR');
    try {
      if (blue || f.format?.startsWith('RGB')) {
        const px = new Uint8ClampedArray(f.codedWidth * f.codedHeight * 4);
        await f.copyTo(px, { rect: { x: 0, y: 0, width: f.codedWidth, height: f.codedHeight }, layout: [{ offset: 0, stride: f.codedWidth * 4 }] });
        if (blue) for (let i = 0; i < px.length; i += 4) { const v = px[i]; px[i] = px[i + 2]; px[i + 2] = v; }
        return new ImageData(px, f.codedWidth, f.codedHeight);
      }
    } finally { f.close(); d.close(); }
  } catch { /* a browser that has no decoder for this kind: by the canvas */ }
  const bmp = await createImageBitmap(new Blob([b], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}

const kept = new Map<string, Promise<Float32Array | null>>();
export function tile(z: number, x: number, y: number): Promise<Float32Array | null> {
  const key = `${z}/${x}/${y}`;
  let p = kept.get(key);
  if (!p) kept.set(key, (p = load(z, x, y).catch((e) => { kept.delete(key); throw e; })));
  return p;
}
async function load(z: number, x: number, y: number): Promise<Float32Array | null> {
  const file = z <= 12 ? 'planet' : `6-${x >> (z - 6)}-${y >> (z - 6)}`;
  let b: ArrayBuffer | null = null;
  try { b = await pm(`${MAPTERHORN}${file}.pmtiles`).tile(z, x, y); } catch (e) { if (!(e instanceof Missing)) { if (z > 12) return null; return plain(z, x, y); } }
  return b && metres(await pixels(b, 'image/webp'));
}
function metres({ data, width }: ImageData): Float32Array {
  const h = new Float32Array(PX * PX), k = width / PX;
  for (let j = 0, o = 0; j < PX; j++) for (let i = 0; i < PX; i++, o++) {
    const q = (Math.floor(j * k) * width + Math.floor(i * k)) * 4;
    h[o] = data[q] * 256 + data[q + 1] + data[q + 2] / 256 - 32768;
  }
  return h;
}
/** The same tile put together from the four half as wide ones of the older set. */
async function plain(z: number, x: number, y: number): Promise<Float32Array> {
  const h = new Float32Array(PX * PX);
  await Promise.all([0, 1, 2, 3].map(async (q) => {
    const a = q & 1, b = q >> 1, r = await bytes(`${AWS}${z + 1}/${x * 2 + a}/${y * 2 + b}.png`).catch((e) => { if (e instanceof Missing) return null; throw e; });
    if (!r) return;
    const { data } = await pixels(r, 'image/png');
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const o = (j * 256 + i) * 4; h[(j + b * 256) * PX + i + a * 256] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768; }
  }));
  return h;
}

/** How the files of the heights begin, and with a spot where its tiles lie in them: asked before anybody has chosen a place (plot.ts, `ready`). */
export async function readyHeights(frame?: Frame): Promise<void> {
  const planet = pm(`${MAPTERHORN}planet.pmtiles`);
  await planet.zooms();
  if (!frame) return;
  const [u, v] = merc(frame.lat, frame.lon), at = (z: number): [number, number, number] => [z, Math.floor(u * 2 ** z), Math.floor(v * 2 ** z)], [, x, y] = at(6);
  await Promise.all([planet.weigh([12, 10, 8].map(at)), pm(`${MAPTERHORN}6-${x}-${y}.pmtiles`).weigh([16, 13].map(at)).catch(() => 0)]);
}

/** The part of a tile's nearest forebear that lies under it. */
async function above(z: number, x: number, y: number): Promise<Float32Array> {
  for (let k = 1; k <= 8 && z - k >= 0; k++) {
    const up = await tile(z - k, x >> k, y >> k);
    if (!up) continue;
    const h = new Float32Array(PX * PX), s = 2 ** k, x0 = ((x % s) * PX) / s, y0 = ((y % s) * PX) / s;
    for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) h[j * PX + i] = cubic(up, PX, PX, x0 + (i + 0.5) / s - 0.5, y0 + (j + 0.5) / s - 0.5);
    return h;
  }
  return new Float32Array(PX * PX);
}

/** A smooth surface through the points (Catmull and Rom's), at a spot counted in points. */
export function cubic(a: Float32Array, w: number, h: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
  const s2 = s * s, s3 = s2 * s, a0 = -0.5 * s3 + s2 - 0.5 * s, a1 = 1.5 * s3 - 2.5 * s2 + 1, a2 = -1.5 * s3 + 2 * s2 + 0.5 * s, a3 = 0.5 * s3 - 0.5 * s2;
  const i0 = i < 1 ? (i < 0 ? 0 : i) : i - 1 > w - 1 ? w - 1 : i - 1, i1 = i < 0 ? 0 : i > w - 1 ? w - 1 : i, i2 = i + 1 < 0 ? 0 : i + 1 > w - 1 ? w - 1 : i + 1, i3 = i + 2 < 0 ? 0 : i + 2 > w - 1 ? w - 1 : i + 2;
  const row = (r: number) => { const o = (r < 0 ? 0 : r > h - 1 ? h - 1 : r) * w; return a[o + i0] * a0 + a[o + i1] * a1 + a[o + i2] * a2 + a[o + i3] * a3; };
  const t2 = t * t, t3 = t2 * t;
  return row(j - 1) * (-0.5 * t3 + t2 - 0.5 * t) + row(j) * (1.5 * t3 - 2.5 * t2 + 1) + row(j + 1) * (-1.5 * t3 + 2 * t2 + 0.5 * t) + row(j + 2) * (0.5 * t3 - 0.5 * t2);
}

/** The deepest zoom that has the spot, from `z` up: read off the files' tables, for the tiles themselves are half a second more. */
async function deepest(frame: Frame, z: number): Promise<number> {
  const [u, v] = merc(frame.lat, frame.lon), at = (q: number): [number, number, number] => [q, Math.floor(u * 2 ** q), Math.floor(v * 2 ** q)], [, x, y] = at(6), near = pm(`${MAPTERHORN}6-${x}-${y}.pmtiles`);
  const got = await Promise.all([0, 1, 2, 3].map((k) => z - k > 12 && near.has(...at(z - k)).catch(() => false)));
  const k = got.indexOf(true);
  return k < 0 ? Math.min(z, 12) : z - k;
}

export async function heights(frame: Frame, step: (done: number, close?: Close) => void): Promise<Heights> {
  kept.clear();
  const finest = deepest(frame, WANT[0]), D = Math.cos((frame.lat * Math.PI) / 180);
  let asked = 0, had = 0;
  const rings = RINGS.map(async ({ half, n }, r): Promise<Land> => {
    // (the world as a whole is there down to zoom 12: the far squares need not wait to hear how fine the survey is)
    const z = Math.max(1, Math.min(WANT[r], WANT[r] > 12 ? await finest : 12) - (r && D < 0.5 ? 1 : 0)), T = 2 ** z, net = frame.net(half, 0, 0, n), cell = (2 * half) / n;
    // what the square covers of the map; past the date line the count goes on
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    const here = merc(frame.lat, frame.lon)[0], wrap = (u: number) => (u - here > 0.5 ? u - 1 : u - here < -0.5 ? u + 1 : u);
    for (let k = 0; k <= 16; k++) for (const [i, j] of [[0, k / 16], [1, k / 16], [k / 16, 0], [k / 16, 1]]) { const [u, v] = net(i * n - 0.5, j * n - 0.5), w = wrap(u); u0 = Math.min(u0, w); u1 = Math.max(u1, w); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const x0 = Math.floor(u0 * T), x1 = Math.floor(u1 * T), y0 = Math.max(0, Math.floor(v0 * T)), y1 = Math.min(T - 1, Math.floor(v1 * T)), W = (x1 - x0 + 1) * PX, H = (y1 - y0 + 1) * PX, all = new Float32Array(W * H), jobs: Promise<void>[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      asked++;
      const tx = ((x % T) + T) % T;
      jobs.push(tile(z, tx, y).then((h) => h ?? above(z, tx, y)).then((h) => { for (let j = 0; j < PX; j++) all.set(h.subarray(j * PX, (j + 1) * PX), ((y - y0) * PX + j) * W + (x - x0) * PX); step(++had / asked); }));
    }
    await Promise.all(jobs);
    const h = new Float32Array(n * n);
    // a square with several of the map's points to each of its own takes their mean
    const fat = Math.max(1, Math.round((cell * T * PX) / (40075017 * D)));
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
      const [u, v] = net(i, j), x = (wrap(u) * T - x0) * PX - 0.5, y = (v * T - y0) * PX - 0.5;
      if (fat < 2) { h[o] = cubic(all, W, H, x, y); continue; }
      let s = 0;
      for (let b = 0; b < fat; b++) for (let a = 0; a < fat; a++) s += all[Math.min(H - 1, Math.max(0, Math.round(y + b - (fat - 1) / 2))) * W + Math.min(W - 1, Math.max(0, Math.round(x + a - (fat - 1) / 2)))];
      h[o] = s / (fat * fat);
    }
    if (cell < 3) whole(h, n, cell, spiky(h, n, cell));
    return { half, n, cell, h };
  }), above_ = rings[0].then(({ h: g, n }) => { const o = (n / 2) * n + n / 2; return (g[o] + g[o - 1] + g[o - n] + g[o - n - 1]) / 4; });
  // (each is laid level with the spot as soon as it is there)
  const level = rings.map(async (r) => { const l = await r, up = await above_, { h, n, cell, half } = l; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) h[k] -= up + drop((i + 0.5) * cell - half, (j + 0.5) * cell - half); return l; });
  Promise.all(level.slice(0, 2)).then(async (l) => step(had / asked, { lands: l.map((q) => ({ ...q, h: q.h.slice() })), up: await above_ })).catch(() => undefined);
  const lands = await Promise.all(level), up = await above_;
  kept.clear();
  return { lands, up, native: (40075017 * D) / (2 ** (await finest) * PX) };
}

/** Heights the way the page reads them (ground-sums.ts): sixteen bits, each row as steps from the point before; high bytes, then low. */
export function packed(h: Float32Array, n: number): { file: Uint8Array<ArrayBuffer>; min: number; max: number } {
  let min = Infinity, max = -Infinity;
  for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  if (!(max > min)) max = min + 1;
  const k = n * n, file = new Uint8Array(k * 2), s = 65535 / (max - min);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0, was = 0; i < n; i++, o++) { const v = Math.round((h[o] - min) * s), d = (v - was) & 65535; was = v; file[o] = d >> 8; file[k + o] = d & 255; }
  return { file, min, max };
}
