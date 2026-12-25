// PMTILES: a whole map of tiles in one file, read by asking for pieces of it (github.com/protomaps/PMTiles, version 3).

import { ask } from '../ask';

type Packed = number;
const Packed = { Gzip: 2 } as const;
interface Entry { id: number; run: number; at: number; size: number }

export async function gunzip(b: BlobPart): Promise<ArrayBuffer> {
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** THE DOORS OF A STORE. The map, the satellite's pictures and the heights lie in Amazon's stores in Oregon, which speak the old HTTP: a browser fetches six
 *  things at a time from one address and lets the rest wait, and a draft asks for four hundred pieces. The same store answers under several addresses, so the
 *  pieces are shared out among them, each always by the same one (or what was fetched once would not be found again in the browser's own store). */
const OREGON = 's3.us-west-2.amazonaws.com', DUAL = 's3.dualstack.us-west-2.amazonaws.com', DASH = 's3-us-west-2.amazonaws.com';
/** Doors that were found shut: some networks let only the first name through. */
const shut = new Set<string>();
/** How to ask for what begins `at` so many bytes in a file: by a door of its own the first time, and by the file's first address if that one is shut. `beside` one that keeps
 *  its answer to itself, by the next one or the one after. */
export function door(url: string, at: number): (go: number, beside?: number) => string {
  const m = /^https:\/\/(?:([\w-]+)\.)?s3(?:\.us-west-2)?\.amazonaws\.com\/(.*)$/s.exec(url);
  if (!m || (!m[1] && !url.startsWith(`https://${OREGON}/`))) return () => url;
  const store = m[1] ?? m[2].slice(0, m[2].indexOf('/')), rest = m[1] ? m[2] : m[2].slice(store.length + 1);
  // (a store with a plain name has four addresses to itself, so the map never waits behind the heights, whose store has a name with dots in it and is known by the common ones only)
  const all = [...new Set([url, ...(m[1] ? [OREGON, DUAL, DASH].map((d) => `https://${store}.${d}/${rest}`) : [DUAL, DASH].map((d) => `https://${d}/${store}/${rest}`))])];
  let h = Math.imul(at % 4294967291, 2654435761) ^ at;
  for (let i = Math.max(0, rest.length - 40); i < rest.length; i++) h = Math.imul(h ^ rest.charCodeAt(i), 16777619);
  const k = ((h ^ (h >>> 15)) >>> 0) % all.length, own = all[k], host = new URL(own).host;
  return (go, beside) => { if (beside) { const next = all[(k + beside) % all.length]; return shut.has(new URL(next).host) ? url : next; } if (go && own !== url) shut.add(host); return shut.has(host) ? url : own; };
}

/** A piece of a file. `later`: what else is asked for of the same store comes before it.
 *  A PIECE CAN COME SHORT, and nothing says so: the street plan and the draft ask for the same tiles at the same time, Chrome's own store then fetches only what
 *  it lacks, up to the next 4096 bytes, and now and then hands over that much and no more (seen in 11 of 24 openings of Soho with the far files served from the same computer, in none of 24 over a real line; the draft ended there, with "Failed to
 *  fetch", for that is what a cut gzip is called). So its length is looked at, and a short one is fetched once more past that store. A file that is itself shorter
 *  than what was asked for comes short twice, and is taken as it is.
 *  EACH PIECE GOES BY A NAME OF ITS OWN (`?from-size`, which a store of files takes no notice of). Under one name Chrome fetches the pieces of a file strictly one after
 *  another, however many lines are free, for its own store lets only one of them write at a time: nine tiles of the map took 1.5 seconds that way and take 0.4 side by side (2026-12-25). */
export async function piece(url: string, at: number, size: number, signal?: AbortSignal, later = false): Promise<ArrayBuffer> {
  const own = (u: string): string => `${u}${u.includes('?') ? '&' : '?'}${at}-${size}`, by = door(url, at);
  const get = (cache?: RequestCache) => ask(own(url), (r) => r.arrayBuffer(), { headers: { Range: `bytes=${at}-${at + size - 1}` }, signal, ...(cache ? { cache } : {}), ...(later ? { priority: 'low' as const } : {}) }, (go, beside) => own(by(go, beside)));
  const b = await get();
  return b.byteLength < size ? get('no-store') : b;
}

/** Where a tile comes in the file's order: along a Hilbert curve, zoom after zoom. */
export function tileId(z: number, x: number, y: number): number {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); } [x, y] = [y, x]; }
    x &= s - 1; y &= s - 1;
  }
  return id;
}

function directory(b: Uint8Array): Entry[] {
  let p = 0;
  const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  const n = v(), out: Entry[] = [];
  for (let i = 0, id = 0; i < n; i++) out.push({ id: (id += v()), run: 0, at: 0, size: 0 });
  for (const e of out) e.run = v();
  for (const e of out) e.size = v();
  for (let i = 0; i < n; i++) { const o = v(); out[i].at = o === 0 && i ? out[i - 1].at + out[i - 1].size : o - 1; }
  return out;
}

export class PMTiles {
  private readonly dirs = new Map<number, Promise<Entry[]>>();
  private front: Promise<{ b: ArrayBuffer; root: number; rootSize: number; leaf: number; data: number; inside: Packed; tiles: Packed; min: number; max: number }> | null = null;
  readonly url: string;
  constructor(url: string) { this.url = url; }

  private head() {
    return (this.front ??= piece(this.url, 0, 16384).then((b) => {
      const d = new DataView(b), q = (o: number) => Number(d.getBigUint64(o, true));
      if (d.getUint16(0, true) !== 0x4d50) throw new Error(`${this.url} is no PMTiles`);
      return { b, root: q(8), rootSize: q(16), leaf: q(40), data: q(56), inside: d.getUint8(97) as Packed, tiles: d.getUint8(98) as Packed, min: d.getUint8(100), max: d.getUint8(101) };
    }));
  }
  async zooms(): Promise<[number, number]> { const h = await this.head(); return [h.min, h.max]; }

  private dir(at: number, size: number): Promise<Entry[]> {
    let p = this.dirs.get(at);
    if (!p) {
      this.dirs.set(at, (p = this.head().then(async (h) => {
        const raw = at + size <= h.b.byteLength ? h.b.slice(at, at + size) : await piece(this.url, at, size);
        return directory(new Uint8Array(h.inside === Packed.Gzip ? await gunzip(raw) : raw));
      })));
      p.catch(() => this.dirs.delete(at));
    }
    return p;
  }

  /** Where a tile lies in the file, and how large it is packed; null where the map has none. */
  private async find(z: number, x: number, y: number): Promise<{ at: number; size: number } | null> {
    const h = await this.head(), id = tileId(z, x, y);
    if (z < h.min || z > h.max) return null;
    let at = h.root, size = h.rootSize;
    for (let deep = 0; deep < 4; deep++) {
      const d = await this.dir(at, size);
      let lo = 0, hi = d.length - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (d[m].id <= id) lo = m + 1; else hi = m - 1; }
      const e = d[hi];
      if (!e) return null;
      if (!e.run) { at = h.leaf + e.at; size = e.size; continue; }
      if (id >= e.id + e.run) return null;
      return { at: h.data + e.at, size: e.size };
    }
    return null;
  }
  /** How many bytes some tiles are together, before any of them is fetched. */
  async weigh(l: [number, number, number][]): Promise<number> { return (await Promise.all(l.map((t) => this.find(...t)))).reduce((a, t) => a + (t?.size ?? 0), 0); }

  /** Whether the map has a tile, without fetching it. */
  async has(z: number, x: number, y: number): Promise<boolean> { return !!(await this.find(z, x, y)); }

  /** A tile's bytes, unpacked; null where the map has none. */
  async tile(z: number, x: number, y: number, later = false): Promise<ArrayBuffer | null> {
    const h = await this.head(), t = await this.find(z, x, y);
    if (!t) return null;
    const b = await piece(this.url, t.at, t.size, undefined, later);
    return h.tiles === Packed.Gzip ? gunzip(b) : b;
  }
}
