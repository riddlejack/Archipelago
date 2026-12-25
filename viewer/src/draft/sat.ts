// WHAT THE SATELLITE SAW: the colour of the ground from Sentinel-2, out of its open archive on AWS. The files hold the picture at several
// sizes, cut in squares, so that a page can ask for the few it needs.
import type { Frame } from './frame';
import { ask } from '../ask';
import { door, piece } from './pmtiles';
import { folder } from '../sources';

const S2 = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/';
/** What 255 stands for in its colour pictures: the share of light sent back. (Set against the bands themselves: 254 is 2,496 of their ten thousand.) */
const FULL = 0.25;
const RAD = Math.PI / 180;

/** Metres of a place in the grid of a UTM zone (Krueger's series), as the pictures are laid. */
export function utm(zone: number, south: boolean, lat: number, lon: number): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64), al = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3];
  const p = lat * RAD, l = (((lon - (zone * 6 - 183) + 540) % 360) - 180) * RAD, e = (2 * Math.sqrt(n)) / (1 + n), t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  al.forEach((v, j) => { const k = 2 * (j + 1); E += v * Math.cos(k * xi) * Math.sinh(k * eta); N += v * Math.sin(k * xi) * Math.cosh(k * eta); });
  return [500000 + 0.9996 * A * E, (south ? 1e7 : 0) + 0.9996 * A * N];
}

/** The squares of the archive's own grid that may hold a place: its own first, and the one next door by the count of the zone beside, where a zone ends near by. */
export function squares(lat: number, lon: number): { zone: number; id: string }[] {
  if (lat > 83.5 || lat < -79.5) return [];
  const band = 'CDEFGHJKLMNPQRSTUVWXX'[Math.floor((lat + 80) / 8)], own = Math.min(60, Math.floor((lon + 180) / 6) + 1), left = (((lon + 180) % 6) + 6) % 6, edge = 1.3 / Math.cos(lat * RAD), out: { zone: number; id: string }[] = [];
  const zones = [own, ...(left < edge ? [((own + 58) % 60) + 1] : []), ...(6 - left < edge ? [(own % 60) + 1] : [])];
  // Norway's south and Svalbard have zones of other widths
  if (band === 'V' && lon >= 3 && lon < 12) zones.unshift(32);
  if (band === 'X' && lon >= 0 && lon < 42) zones.unshift(lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37);
  for (const zone of new Set(zones)) {
    const [e, n] = utm(zone, lat < 0, lat, lon);
    if (e < 1e5 || e >= 9e5) continue;
    const col = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'][(zone - 1) % 3][Math.floor(e / 1e5) - 1], row = 'ABCDEFGHJKLMNPQRSTUV'[(Math.floor(n / 1e5) + (zone % 2 ? 0 : 5)) % 20];
    out.push({ zone, id: `${zone}/${band}/${col}${row}` });
  }
  return out;
}

export interface Scene { base: string; bad: number; date: string; zone: number; south: boolean }
const scenes = new Map<string, Promise<Scene[]>>();
/** So many papers are read at a time, and no more once one of them tells of a sky as clear as this: the longer one has looked, the less is asked. (A square has 20 to 45 pictures to look through; for the
 *  middle of London 245 papers were read, 22 kB each and six at a time, to choose two, and the whole draft waited two seconds for them.) */
const PAPERS = [8, 16, 40], CLEAR = [4, 6, 6];
/** WHICH PICTURES ARE THE CLEAREST IS KNOWN AHEAD for every square where people live, in the month its kit is of: site/tools/skies.mjs asked the archive once, so a visitor doesn't have to. Under a cloudy
 *  sky that took a first visit three rounds of questions, 1.5 seconds over London, and the ground waited for its colours (2026-12-25). `data/skies/31.json`, for a zone:
 *  { "U/CT/7": "A260708.0 3.2|B250713.0 5" }, each the satellite, the day, the count of that day, and how much of it is lost to clouds; "" where the archive has no such square. Null where nobody has looked. */
const skies = new Map<number, Promise<Record<string, string> | null>>();
async function known(id: string, zone: number, south: boolean, month: number): Promise<Scene[] | null> {
  const at = folder();
  if (!at) return null;
  if (!skies.has(zone)) skies.set(zone, ask(`${at}skies/${zone}.json`, (r) => r.json() as Promise<Record<string, string>>).catch(() => null));
  const said = (await skies.get(zone))?.[`${id.slice(id.indexOf('/') + 1)}/${month}`];
  if (said === undefined) return null;
  if (!said) return []; // (the archive has no such square)
  return said.split('|').map((t) => {
    const [, by, y, m, d, k, bad] = /^(\w)(\d\d)(\d\d)(\d\d)\.(\d+) ([\d.]+)$/.exec(t)!;
    return { base: `${S2}sentinel-s2-l2a-cogs/${id}/20${y}/${Number(m)}/S2${by}_${id.replaceAll('/', '')}_20${y}${m}${d}_${k}_L2A/`, bad: Number(bad), date: `20${y}-${m}-${d}`, zone, south };
  });
}
/** The pictures of a square in a month of the last years, the clearest first of those that were looked at. */
export function clear(id: string, zone: number, south: boolean, month: number): Promise<Scene[]> {
  const key = `${id}/${month}`;
  let p = scenes.get(key);
  if (!p) scenes.set(key, (p = (async () => {
    const now = new Date(), last = now.getUTCFullYear() - (now.getUTCMonth() + 1 > month ? 0 : 1), out: Scene[] = [];
    for (const [years, months] of [[[last, last - 1], [month]], [[last, last - 1], [(month % 12) + 1, ((month + 10) % 12) + 1]]]) {
      const lists = await Promise.all(years.flatMap((y) => months.map((m) => ask(`${S2}?list-type=2&delimiter=/&prefix=sentinel-s2-l2a-cogs/${id}/${y}/${m}/`, (r) => r.text()).catch(() => ''))));
      const names = lists.flatMap((t) => [...t.matchAll(/<CommonPrefixes><Prefix>([^<]+)<\/Prefix>/g)].map(([, at]) => at));
      // (the newest year's come first)
      for (let k = 0; names.length && !(k && out.some((s) => s.bad < CLEAR[Math.min(k, 3) - 1])); k++) await Promise.all(names.splice(0, PAPERS[Math.min(k, 2)]).map(async (at) => {
        const name = at.replace(/\/$/, '').split('/').pop()!, url = `${S2}${at}${name}.json`, j = await ask(url, (r) => r.json() as Promise<{ properties: Record<string, number | string> }>, {}, door(url, 0)).catch(() => null);
        if (!j) return;
        const q = j.properties;
        out.push({ base: S2 + at, zone, south, date: String(q.datetime ?? '').slice(0, 10), bad: Number(q['eo:cloud_cover'] ?? 100) + 0.8 * Number(q['s2:nodata_pixel_percentage'] ?? 0) });
      }));
      out.sort((a, b) => a.bad - b.bad);
      if (out[0]?.bad < 12) break;
    }
    return out;
  })()));
  return p;
}

interface Level { w: number; h: number; side: number; at: number[]; size: number[]; cell: number }
const heads = new Map<string, Promise<{ levels: Level[]; e0: number; n0: number }>>();
/** What sizes a picture is kept in, and where each square of them lies in the file. */
function head(url: string): Promise<{ levels: Level[]; e0: number; n0: number }> {
  let p = heads.get(url);
  if (!p) heads.set(url, (p = piece(url, 0, 16384).then((b) => {
    const d = new DataView(b), levels: Level[] = [];
    let e0 = 0, n0 = 0, cell = 10, first = 0;
    if (d.getUint16(0, true) !== 0x4949 || d.getUint16(2, true) !== 42) throw new Error('not a picture this can read');
    for (let o = d.getUint32(4, true); o && o + 2 < b.byteLength;) {
      const n = d.getUint16(o, true), tag = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        const q = o + 2 + i * 12, t = d.getUint16(q, true), type = d.getUint16(q + 2, true), c = d.getUint32(q + 4, true), size = type === 3 ? 2 : type === 4 ? 4 : type === 12 ? 8 : 0;
        if (!size) continue;
        const at = size * c <= 4 ? q + 8 : d.getUint32(q + 8, true);
        if (at + size * c > b.byteLength) continue;
        tag.set(t, Array.from({ length: c }, (_, k) => (size === 2 ? d.getUint16(at + k * 2, true) : size === 4 ? d.getUint32(at + k * 4, true) : d.getFloat64(at + k * 8, true))));
      }
      const w = tag.get(256)![0];
      if (!first) { first = w; [cell] = tag.get(33550) ?? [10]; [, , , e0, n0] = tag.get(33922) ?? [0, 0, 0, 0, 0]; }
      if (tag.get(259)?.[0] === 8 && tag.get(324) && tag.get(325)) levels.push({ w, h: tag.get(257)![0], side: tag.get(322)![0], at: tag.get(324)!, size: tag.get(325)!, cell: (cell * first) / w });
      o = d.getUint32(o + 2 + n * 12, true);
    }
    return { levels, e0, n0 };
  })));
  return p;
}

async function square(url: string, l: Level, k: number, later: boolean): Promise<Uint8Array | null> {
  if (!l.size[k]) return null;
  const b = await piece(url, l.at[k], l.size[k], undefined, later), raw = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), row = l.side * 3;
  for (let j = 0; j < l.side; j++) for (let i = j * row + 3, end = (j + 1) * row; i < end; i++) raw[i] += raw[i - 3];
  return raw;
}

/** The same square of one band by itself, which goes on where the colour picture stops at white. */
async function band(url: string, l: Level, k: number, later: boolean): Promise<Uint16Array | null> {
  if (!l.size[k]) return null;
  const b = await piece(url, l.at[k], l.size[k], undefined, later), raw = new Uint16Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  for (let j = 0; j < l.side; j++) for (let i = j * l.side + 1, end = (j + 1) * l.side; i < end; i++) raw[i] += raw[i - 1];
  return raw;
}

export interface Seen { half: number; n: number; /** red, green, blue one after another, 0 to 1; less than 0 where nothing was seen */ rgb: Float32Array; from: string[] }

/** Whether a cloud or thick haze lay over the middle of a picture: even what is darkest there, roofs, leaves and water, is bright, and nothing has a hue. */
function veiled(rgb: Float32Array, n: number, half: number): boolean {
  const lum: number[] = [], w = Math.min(n >> 1, Math.round((1100 / half) * (n / 2))), step = Math.max(1, Math.round(w / 40));
  let hue = 0;
  for (let j = (n >> 1) - w; j < (n >> 1) + w; j += step) for (let i = (n >> 1) - w; i < (n >> 1) + w; i += step) {
    const o = (j * n + i) * 3, a = rgb[o], b = rgb[o + 1], c = rgb[o + 2];
    if (a < 0) continue;
    lum.push(a * 0.3 + b * 0.6 + c * 0.1); hue += (Math.max(a, b, c) - Math.min(a, b, c)) / Math.max(a, b, c, 1e-3);
  }
  return lum.length > 100 && hue / lum.length < 0.15 && lum.sort((p, q) => p - q)[Math.floor(lum.length / 10)] > 0.091;
}

/** The ground's colour on a square round the spot. `most`: how many of the archive's pictures to look at. `later`: what else a draft fetches comes first. `look`: ask the archive which are clear, whatever is known. */
export async function seen(frame: Frame, half: number, n: number, month: number, fine: number, most: number, later: boolean | Promise<void> = false, look = false): Promise<Seen | null> {
  const rgb = new Float32Array(n * n * 3).fill(-1), from: string[] = [], south = frame.lat < 0;
  let left = n * n;
  const spots = half < 12000 ? [[0, 0]] : [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]], ids = new Map<string, { zone: number; id: string }>();
  for (const [x, z] of spots) for (const s of squares(...frame.spot(x * half, z * half))) if (!ids.has(s.id)) ids.set(s.id, s);
  let ahead = false;
  const lots = await Promise.all([...ids.values()].slice(0, most + 2).map(async (s) => { const had = look ? null : await known(s.id, s.zone, south, month); ahead ||= !!had; return had ?? clear(s.id, s.zone, south, month).catch(() => []); }));
  // the clearest of each square, then the second of each
  const order = [0, 1, 2].flatMap((k) => lots.map((l) => l[k]).filter((s) => s && s.bad < (k ? 40 : 90))).slice(0, most * 2);
  let used = 0, held = 0, spare: { rgb: Float32Array; got: number; date: string } | null = null; // (the clearest one with a cloud before the spot, for want of a better)
  // what a picture has of the square: its points there, and where in them each point of the net lies
  const K = 16, part = async (s: Scene) => {
    const url = `${s.base}TCI.tif`, { levels, e0, n0 } = await head(url), l = [...levels].reverse().find((q) => q.cell <= fine) ?? levels[0];
    // where each point of the square lies in the picture, on a coarse net
    const X = new Float64Array((K + 1) ** 2), Y = new Float64Array((K + 1) ** 2);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let b = 0, o = 0; b <= K; b++) for (let a = 0; a <= K; a++, o++) {
      const [e, m] = utm(s.zone, s.south, ...frame.spot(-half + (2 * half * a) / K, -half + (2 * half * b) / K));
      X[o] = (e - e0) / l.cell - 0.5; Y[o] = (n0 - m) / l.cell - 0.5;
      x0 = Math.min(x0, X[o]); x1 = Math.max(x1, X[o]); y0 = Math.min(y0, Y[o]); y1 = Math.max(y1, Y[o]);
    }
    const across = Math.ceil(l.w / l.side), cx0 = Math.max(0, Math.floor(x0)), cx1 = Math.min(l.w - 1, Math.ceil(x1) + 1), cy0 = Math.max(0, Math.floor(y0)), cy1 = Math.min(l.h - 1, Math.ceil(y1) + 1), W = cx1 - cx0 + 1, H = cy1 - cy0 + 1;
    if (W < 2 || H < 2) return null;
    await later;
    const px = new Uint8Array(W * H * 3), jobs: Promise<void>[] = [];
    for (let b = Math.floor(cy0 / l.side); b <= Math.floor(cy1 / l.side); b++) for (let a = Math.floor(cx0 / l.side); a <= Math.floor(cx1 / l.side); a++) {
      jobs.push(square(url, l, b * across + a, !!later).then((t) => {
        if (!t) return;
        for (let y = Math.max(cy0, b * l.side); y <= Math.min(cy1, (b + 1) * l.side - 1); y++) {
          const i0 = Math.max(cx0, a * l.side), i1 = Math.min(cx1, (a + 1) * l.side - 1), o = ((y - b * l.side) * l.side + (i0 - a * l.side)) * 3;
          px.set(t.subarray(o, o + (i1 - i0 + 1) * 3), ((y - cy0) * W + i0 - cx0) * 3);
        }
      }));
    }
    await Promise.all(jobs);
    // red sand, chalk and salt send back more than the picture has a number for: how much, their bands know (snow is white enough as it is)
    const F = Float32Array.from(px, (v) => (v / 255) * FULL), over = [0, 0, 0];
    for (let o = 0; o < px.length; o++) if (px[o] > 253) over[o % 3]++;
    if (over[2] < 0.5 * W * H) await Promise.all([4, 3, 2].map(async (which, c) => {
      if (over[c] < 0.03 * W * H) return;
      const from = `${s.base}B0${which}.tif`, m = (await head(from)).levels.find((q) => q.w === l.w && q.side === l.side), more: Promise<void>[] = [];
      if (!m) return;
      for (let b = Math.floor(cy0 / m.side); b <= Math.floor(cy1 / m.side); b++) for (let a = Math.floor(cx0 / m.side); a <= Math.floor(cx1 / m.side); a++) more.push(band(from, m, b * across + a, !!later).then((t) => {
        if (t) for (let y = Math.max(cy0, b * m.side); y <= Math.min(cy1, (b + 1) * m.side - 1); y++) for (let x = Math.max(cx0, a * m.side); x <= Math.min(cx1, (a + 1) * m.side - 1); x++) {
          const q = ((y - cy0) * W + x - cx0) * 3 + c;
          if (px[q] > 253) F[q] = Math.min(0.8, Math.max(FULL, t[(y - b * m.side) * m.side + x - a * m.side] / 1e4));
        }
      }));
      await Promise.all(more);
    })).catch((e) => console.warn('draft: a band of the satellite could not be read', e));
    return { px, F, X, Y, W, H, cx0, cy0 };
  }, coming = new Map<Scene, ReturnType<typeof part>>(), fetched = (s: Scene): ReturnType<typeof part> => { let p = coming.get(s); if (!p) { coming.set(s, (p = part(s))); p.catch(() => null); } return p; };
  // (far round the spot each square of the archive gives its own part, so that all of them are fetched at once: one after another they took three seconds over London)
  if (spots.length > 1) order.slice(0, Math.min(most, lots.filter((l) => l.length).length)).forEach(fetched);
  for (const s of order) {
    if (left < n * n * 0.01 || used >= most) break;
    try {
      const there = await fetched(s);
      if (!there) continue;
      const { px, F, X, Y, W, H, cx0, cy0 } = there;
      const was = rgb.slice();
      let got = 0;
      for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
        if (rgb[o * 3] >= 0) continue;
        const u = ((i + 0.5) / n) * K, v = ((j + 0.5) / n) * K, a = Math.floor(u), b = Math.floor(v), q = b * (K + 1) + a, r = q + K + 1, su = u - a, sv = v - b;
        const x = (X[q] * (1 - su) + X[q + 1] * su) * (1 - sv) + (X[r] * (1 - su) + X[r + 1] * su) * sv - cx0, y = (Y[q] * (1 - su) + Y[q + 1] * su) * (1 - sv) + (Y[r] * (1 - su) + Y[r + 1] * su) * sv - cy0, xi = Math.floor(x), yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) continue;
        const p = (yi * W + xi) * 3, w = p + W * 3, sx = x - xi, sy = y - yi;
        if (!(px[p] | px[p + 1] | px[p + 2]) || !(px[w + 3] | px[w + 4] | px[w + 5])) continue; // (never seen)
        for (let c = 0; c < 3; c++) rgb[o * 3 + c] = (F[p + c] * (1 - sx) + F[p + 3 + c] * sx) * (1 - sy) + (F[w + c] * (1 - sx) + F[w + 3 + c] * sx) * sy;
        got++;
      }
      if (got && veiled(rgb, n, half)) {
        spare ??= { rgb: rgb.slice(), got, date: s.date }; rgb.set(was);
        if (++held > 2) break;
        // two more are looked at: where it never freezes those of half a year later, for the rains last months
        if (held === 1 && Math.abs(frame.lat) < 25) { const dry = await Promise.all([...ids.values()].slice(0, 2).map((q) => clear(q.id, q.zone, south, ((month + 5) % 12) + 1).catch(() => []))); order.splice(order.indexOf(s) + 1, 0, ...dry.flatMap((l) => l.slice(0, 1)).filter((q) => q.bad < 40)); }
        continue;
      }
      if (got) { left -= got; used++; from.push(s.date); }
    } catch (e) { console.warn('draft: a satellite picture could not be read', e); }
  }
  if (spare) { let got = 0; for (let o = 0; o < rgb.length; o += 3) if (rgb[o] < 0 && spare.rgb[o] >= 0) { for (let c = 0; c < 3; c++) rgb[o + c] = spare.rgb[o + c]; got++; } if (got > 0.02 * n * n) from.push(spare.date); left -= got; }
  if (left > n * n * 0.6) return ahead ? seen(frame, half, n, month, fine, most, later, true) : null; // (what was known ahead is no longer there, or was too little)
  return { half, n, rgb, from };
}
