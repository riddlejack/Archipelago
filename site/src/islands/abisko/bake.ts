// The island's mount-time CPU work, baked once per cut into a file beside the cut's raster, so a visit fetches it
// instead of recomputing it (ISLANDS.md 12: the whole island within 2 s). Everything here is seeded and pure, so the
// file holds exactly the bytes the live functions make (the live functions stay, as the fallback).
//
//   what is baked   the cut's heights with the lake's snow and the land's carving in them (shore.ts shapeLake,
//                   snow-sastrugi.ts carveLand), the lake's snow as half floats, and the ground's packed form texture
//                   (ground-tex.ts formField + snow-sastrugi.ts packForm)
//   off the thread  the drawn fields of ground-tex.ts the mount asks for (snowTile, windField, crackNet, jagTile,
//                   tillGrain: noise, which gzip cannot shorten) are made in workers (fields-worker.ts) while the
//                   main thread fetches and lays out the cut, and handed to the producers by their exact arguments
//   the file        /_islands/abisko/<cut bin stem>.bake.bin (shore66.bin: shore66.bake.bin), gzip; inside, a
//                   header naming its key and parts, then the parts' bytes
//   the key         a hash of the cut's raster, its JSON, the source text of every file that makes what is baked
//                   (this one, terrain.ts, shore.ts, snow-sastrugi.ts, ground-tex.ts) and three's revision: a re-cut
//                   or an edit to any of those files and the bake is not used (the live functions run, and the
//                   console says so once)
//   made by         node pipeline/island_abisko_bake.mjs [cut ...]   (all cuts by default; it bundles this file with
//                   esbuild and runs the very same code under node, then checks the file reads back)
//   lab             ?bake=off computes everything live; ?bake=check computes it live as well and compares every part
//                   with the file's, byte for byte (console.info); ?bakeset=<tag> reads <stem>.bake-<tag>.bin (a
//                   builder's bake beside the landed one; the script's --set <tag> writes it)
//   a grown cut     (GROW-SPEC.md) the inset's bake is the 66 m cut's own; the ground round it has one of its own,
//                   <band bin stem>.bake.bin (computeGrown): the land's carving outside the inset into the band's
//                   heights, its form texture, the shore distance smoothed past the band's 8-bit steps, and the
//                   inset's heights and lake snow handed over across its border
import { DataUtils, REVISION } from 'three/webgpu';
import { fieldKey, formField, useBaked } from './ground-tex';
import { shapeLake } from './shore';
import { carveLand, carvedFor, packForm } from './snow-sastrugi';
import { frameOf, windToward, type CutDoc, type GrownDoc } from './terrain';
import srcBake from './bake.ts?raw';
import srcGroundTex from './ground-tex.ts?raw';
import srcShore from './shore.ts?raw';
import srcSastrugi from './snow-sastrugi.ts?raw';
import srcTerrain from './terrain.ts?raw';

/** the container's own layout; bump it when the format changes */
const FORMAT = 1;
const MAGIC = 0x314b4241; // 'ABK1' little-endian

/** The cut as loadTerrain shapes it before any three object is made. */
export interface ShapedCut {
  /** metres above the ice, row 0 at z = -size/2, with the lake's snow and the land's carving in them */
  heights: Float32Array;
  /** RGBA8 per cell (a view on the raster's bytes) */
  meta: Uint8Array;
  /** the lake's snow (shore.ts LakeSnow), RGBA half floats per cell */
  lake: Uint16Array;
}

/** The ground's form texture (ground.ts shared): formField's forms with the land's carving, M x M RGBA8. */
export interface PackedForm {
  m: number;
  data: Uint8Array;
  slopeSpan: number;
}

/** What a bake holds for a cut. */
export interface Baked extends Omit<ShapedCut, 'meta'> {
  form: PackedForm;
  /** ground-tex.ts's fields under their exact arguments (fieldKey), for useBaked */
  fields: [string, unknown][];
}

/** The raster's heights decoded, the lake's snow shaped and the land carved (the live path). */
export function shapeCut(buf: ArrayBuffer, doc: CutDoc): ShapedCut {
  const n = doc.n;
  const raw = new Uint16Array(buf, 0, n * n);
  const meta = new Uint8Array(buf, n * n * 2, n * n * 4);
  const heights = new Float32Array(n * n);
  const span = doc.max_m - doc.min_m;
  for (let i = 0; i < n * n; i++) heights[i] = doc.min_m + (raw[i] / 65535) * span;
  // the lake's snow as the record's wind leaves it (the raster's own is rewritten here; the land's is the raster's)
  const lake = shapeLake(heights, meta, n, doc.size_m, windToward(doc), frameOf(doc));
  const half = new Uint16Array(lake.data.length);
  for (let i = 0; i < lake.data.length; i++) half[i] = DataUtils.toHalfFloat(lake.data[i]);
  return { heights, meta, lake: half };
}

/** The ground's form texture from the shaped heights (the live path; a terrain without carving carves nothing). */
export function formFor(heights: Float32Array, n: number, size: number, windDeg: number): PackedForm {
  const raw = formField(heights, n, size, windDeg);
  const c = carvedFor(heights) ?? { m: 256, data: new Uint8Array(256 * 256 * 4).fill(128).map((v, i) => (i % 4 === 2 ? 0 : v)), slopeSpan: 0 };
  return { m: c.m, data: packForm(raw, n, c), slopeSpan: c.slopeSpan };
}

/** ground-tex.ts's fields the mount asks for on this cut, with the arguments the callers give them (ground.ts
 *  fieldsFor and cutFaceMaterial, ice.ts iceFields), in groups of about equal cost: a caller that changes its
 *  arguments misses them and makes its own, never reads a wrong one. */
export function fieldCalls(doc: CutDoc): [string, unknown[]][][] {
  const size = doc.size_m;
  return [
    [['snowTile', ['a', 768, 7]]],
    [['windField', ['a', size, doc.wind_local_deg, Math.round((768 * size) / 60), 31, frameOf(doc).origin]], ['tillGrain', [512, 97]]],
    [['crackNet', [size, Math.round((1024 * size) / 60), 311]], ['jagTile', [256, 613]]],
    // (and the pine, pine.ts: grown whole, thin 1, at every tier under 3; a lower tier grows its own)
    [['growHero', [1]]],
  ];
}

/**
 * The drawn fields made off the main thread (fields-worker.ts, one worker a group), while the main thread fetches
 * and lays out the cut: [fieldKey, field] for useBaked. Empty (each producer then makes its own when it is called)
 * with ?bake=off, without workers, or if a worker fails.
 */
export function startFields(doc: CutDoc): Promise<[string, unknown][]> {
  if (bakeMode() === 'off' || typeof Worker === 'undefined') return Promise.resolve([]);
  const group = (calls: [string, unknown[]][]): Promise<[string, unknown][]> =>
    new Promise((done) => {
      let w: Worker;
      try {
        w = new Worker(new URL('./fields-worker.ts', import.meta.url), { type: 'module' });
      } catch {
        done([]);
        return;
      }
      w.onmessage = (e: MessageEvent<[string, unknown[], unknown][]>) => {
        performance.mark(`abisko:fields:${calls[0][0]}`);
        w.terminate();
        done(e.data.map(([name, args, v]) => [fieldKey(name, args), v]));
      };
      w.onerror = () => {
        w.terminate();
        done([]);
      };
      w.postMessage(calls);
    });
  return Promise.all(fieldCalls(doc).map(group)).then((g) => {
    performance.mark('abisko:fields');
    return g.flat();
  });
}

/** Everything the bake holds, computed live (the bake script, and ?bake=check). The drawn fields are not baked:
 *  they are noise, as many bytes gzipped as raw, and a worker makes them in less time than they take to fetch. */
export function computeBake(buf: ArrayBuffer, doc: CutDoc): Baked {
  useBaked([]);
  const cut = shapeCut(buf, doc);
  const form = formFor(cut.heights, doc.n, doc.size_m, doc.wind_local_deg);
  return { heights: cut.heights, lake: cut.lake, form, fields: [] };
}

// ---- the key ----

/** two 32-bit lanes over bytes, words where it can (not a cryptographic hash: it tells a changed input) */
function hashInto(h: Uint32Array, bytes: Uint8Array): void {
  let a = h[0];
  let b = h[1];
  const words = bytes.byteOffset % 4 === 0 ? new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2) : null;
  const nw = bytes.byteLength >> 2;
  for (let i = 0; i < nw; i++) {
    const w = words ? words[i] : bytes[i * 4] | (bytes[i * 4 + 1] << 8) | (bytes[i * 4 + 2] << 16) | (bytes[i * 4 + 3] << 24);
    a = Math.imul(a ^ w, 0x9e3779b1);
    a = (a << 13) | (a >>> 19);
    b = Math.imul(b + w, 0x85ebca77) ^ (b >>> 15);
  }
  for (let i = nw * 4; i < bytes.byteLength; i++) {
    a = Math.imul(a ^ bytes[i], 0x9e3779b1);
    b = Math.imul(b + bytes[i], 0x85ebca77) ^ (b >>> 15);
  }
  a = Math.imul(a ^ bytes.byteLength, 0xc2b2ae35);
  h[0] = a ^ (a >>> 16);
  h[1] = Math.imul(b ^ (b >>> 13), 0x27d4eb2d);
}
const hex = (v: number): string => (v >>> 0).toString(16).padStart(8, '0');

/** The bake's key for a cut: its raster's bytes, its JSON, the code that makes the bake and three's revision. */
export function cutKey(buf: ArrayBuffer, doc: CutDoc): string {
  const h = new Uint32Array([0x811c9dc5, 0x01000193]);
  const text = new TextEncoder();
  hashInto(h, new Uint8Array(buf));
  // (the JSON with its keys sorted: however a bundler hands the module over, the same document is the same text)
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
  for (const s of [JSON.stringify(canon(doc)), srcBake, srcTerrain, srcShore, srcSastrugi, srcGroundTex, REVISION, String(FORMAT)]) hashInto(h, text.encode(s));
  return hex(h[0]) + hex(h[1]);
}

// ---- the file ----

type Typed = Float32Array | Float64Array | Uint8Array | Uint16Array | Uint32Array | Int32Array | Int16Array;
const KINDS: Record<string, new (b: ArrayBuffer, o: number, n: number) => Typed> = {
  f32: Float32Array, f64: Float64Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array, i16: Int16Array,
};
const kindOf = (v: unknown): string | null => {
  for (const [k, C] of Object.entries(KINDS)) if (v instanceof (C as unknown as typeof Uint8Array)) return k;
  return null;
};

/** A value as JSON with each typed array swapped for a numbered part. */
function split(v: unknown, parts: Typed[]): unknown {
  if (kindOf(v)) {
    parts.push(v as Typed);
    return { $part: parts.length - 1 };
  }
  if (Array.isArray(v)) return v.map((x) => split(x, parts));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, split(x, parts)]));
  return v;
}
function join(v: unknown, parts: Typed[]): unknown {
  if (Array.isArray(v)) return v.map((x) => join(x, parts));
  if (v && typeof v === 'object') {
    const p = (v as { $part?: number }).$part;
    if (typeof p === 'number') return parts[p];
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, join(x, parts)]));
  }
  return v;
}

/** bytes a plane group: a texel of RGBA bytes, a float's four bytes, a texel of RGBA half floats */
const STRIDE: Record<string, number> = { f32: 4, f64: 8, u8: 4, u16: 8, u32: 4, i32: 4, i16: 2 };

/** A part's bytes as planes (every stride-th byte together) each stored as the difference from the byte before it:
 *  what gzip can shorten in a texture or a float raster (the bake's 5 MB form: 2.8 MB gzipped as it lies, about 1.1
 *  as planes of differences). */
function toPlanes(src: Uint8Array, stride: number, out: Uint8Array): void {
  const n = src.byteLength / stride;
  for (let p = 0; p < stride; p++) {
    let last = 0;
    const base = p * n;
    for (let i = 0; i < n; i++) {
      const v = src[i * stride + p];
      out[base + i] = (v - last) & 255;
      last = v;
    }
  }
}
function fromPlanes(src: Uint8Array, stride: number, out: Uint8Array): void {
  const n = src.byteLength / stride;
  for (let p = 0; p < stride; p++) {
    let v = 0;
    const base = p * n;
    for (let i = 0; i < n; i++) {
      v = (v + src[base + i]) & 255;
      out[i * stride + p] = v;
    }
  }
}

/**
 * The file's bytes before gzip: 'ABK1', the header's length (u32), the header (JSON: key, the value with its typed
 * arrays as parts, each part's kind, offset, length and plane stride), padding to 8, the parts at 8-byte offsets,
 * each as planes of differences (toPlanes).
 */
export function encodeBake(key: string, b: Baked | GrownBaked): Uint8Array {
  const parts: Typed[] = [];
  const value = split(b, parts);
  let off = 0;
  const table = parts.map((p) => {
    const at = off;
    off += Math.ceil(p.byteLength / 8) * 8;
    const k = kindOf(p)!;
    return [k, at, p.length, p.byteLength % STRIDE[k] === 0 ? STRIDE[k] : 1] as [string, number, number, number];
  });
  const head = new TextEncoder().encode(JSON.stringify({ format: FORMAT, key, value, parts: table }));
  const start = Math.ceil((8 + head.byteLength) / 8) * 8;
  const out = new Uint8Array(start + off);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, head.byteLength, true);
  out.set(head, 8);
  parts.forEach((p, i) => toPlanes(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), table[i][3], out.subarray(start + table[i][1], start + table[i][1] + p.byteLength)));
  return out;
}

/** The file's bytes back into a bake, or null if they are not one or their key is not `key`. */
export function decodeBake<T = Baked>(bytes: Uint8Array, key: string): T | null {
  if (bytes.byteLength < 8) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const len = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + len))) as { format: number; key: string; value: unknown; parts: [string, number, number, number][] };
  if (head.format !== FORMAT || head.key !== key) return null;
  const start = Math.ceil((8 + len) / 8) * 8;
  const parts = head.parts.map(([k, at, n, stride]) => {
    const C = KINDS[k];
    const v = new C(new ArrayBuffer(n * (C as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT), 0, n);
    const out = new Uint8Array(v.buffer);
    fromPlanes(bytes.subarray(start + at, start + at + out.byteLength), stride, out);
    return v;
  });
  return join(head.value, parts) as T;
}

let told = false;
/** Once a page: why the bake is not used (the island mounts all the same, computing it live). */
export function tellBake(why: string): void {
  tell(why);
}
function tell(why: string): void {
  if (told) return;
  told = true;
  console.info(`abisko: ${why}; computing the ground live (node pipeline/island_abisko_bake.mjs bakes it)`);
}

/** The lab's ?bake= (off, check), or '' */
export function bakeMode(): string {
  return typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('bake') ?? '');
}

/** The lab's ?bakeset= (a builder's bake beside the landed one), or '' */
function bakeSet(): string {
  const v = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('bakeset') ?? '');
  return /^[\w-]+$/.test(v) ? v : '';
}
/** The bake's file name for a raster's: <stem>.bake.bin, or with ?bakeset=<tag> <stem>.bake-<tag>.bin */
export function bakeName(bin: string, set = bakeSet()): string {
  return bin.replace(/\.bin$/, set ? `.bake-${set}.bin` : '.bake.bin');
}

/** The bake's file for a cut's raster, fetched and gunzipped (null if there is none or it cannot be read). */
export async function fetchBake(binUrl: string): Promise<Uint8Array | null> {
  if (bakeMode() === 'off') return null;
  const url = bakeName(binUrl);
  try {
    if (typeof DecompressionStream === 'undefined') {
      tell('this browser cannot gunzip the bake');
      return null;
    }
    const r = await fetch(url);
    if (!r.ok || !r.body) {
      tell(`no bake at ${url}`);
      return null;
    }
    // (stored as gzip, served as plain bytes: gunzipped as it arrives)
    return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (e) {
    tell(`the bake at ${url} could not be read (${(e as Error).message})`);
    return null;
  }
}

/** The bake for this cut if the file is its own (its key is this raster's, JSON's and code's), else null. */
export function openBake(file: Uint8Array | null, buf: ArrayBuffer, doc: CutDoc, key = cutKey(buf, doc)): Baked | null {
  if (!file) return null;
  const b = decodeBake(file, key);
  if (!b) tell(`the bake of ${(doc as { bin?: string }).bin ?? doc.cut} is stale (its cut or its code changed)`);
  return b;
}

/** ?bake=check: every part of the bake beside the live functions' own, byte for byte, on the console. */
export function checkBake(b: Baked, buf: ArrayBuffer, doc: CutDoc): void {
  const live = computeBake(buf, doc);
  useBaked(b.fields);
  const bytes = (v: Typed) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  const same = (x: Typed, y: Typed) => x.byteLength === y.byteLength && bytes(x).every((v, i) => v === bytes(y)[i]);
  const pa: Typed[] = [];
  const pb: Typed[] = [];
  const ja = JSON.stringify(split(live, pa));
  const jb = JSON.stringify(split(b, pb));
  const diff = pa.map((p, i) => (pb[i] && same(p, pb[i]) ? '' : `part ${i}`)).filter(Boolean);
  console.info(`abisko bake check: ${ja === jb && pa.length === pb.length && diff.length === 0 ? 'identical' : `DIFFERS (${ja === jb ? '' : 'structure or numbers; '}${diff.join(', ')})`} (${pa.length} parts)`);
}

// ---- a grown cut: the ground round the inset (GROW-SPEC.md) ----

/** what a grown cut's own bake holds (computeGrown) */
export interface GrownBaked {
  /** per band sample, rect after rect: millimetres added to the band's heights: the land's carving outside the inset
   *  (snow-sastrugi.ts carveLand, by place, as the inset's own), and by the inset the handover of its heights */
  dh: Int16Array;
  /** per band sample: the shore distance in centimetres, smoothed past the raster's 8-bit steps of half a metre (and
   *  handed over to the inset's at its border), so the shoreline is a curve at a pixel and not a stair */
  sd: Int16Array;
  /** the land's form outside the inset (ground.ts reads it as the inset's own form: packForm's layout), FORM_CELL a
   *  texel: one region for each band rect with land, the regions stacked in rows of one atlas, w x h RGBA8 */
  form: { w: number; h: number; cell: number; slopeSpan: number; regions: GrownRegion[]; data: Uint8Array };
}
export interface GrownRegion {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  row: number;
}
/** the outer form's texel (metres): about the inset's own height cell, twice the band's */
const FORM_CELL = 0.125;
/** the shore distance's smoothing (metres): two band cells, past the 8-bit raster's half-metre steps */
const SD_SIGMA = 0.5;
/** the lake snow's (metres): the band holds it hard-edged cell by cell, which a bilinear read draws as a stair of
 *  quarter metres; smoothed over the lake alone, its edges are the curves the inset's have */
const SNOW_SIGMA = 0.35;
/** the inset's handover: how far out it reaches on the lake and on the land (metres), and its smoothing along the border */
const HAND_LAKE = 10;
const HAND_LAND = 3;
const HAND_SIGMA = 0.5;

/** The grown bake's key: the band's bytes, the grown cut's JSON, the inset's own bake key and the same code. */
export function grownKey(bandBuf: ArrayBuffer, doc: GrownDoc, insetKey: string): string {
  const h = new Uint32Array([0x01000193, 0x811c9dc5]);
  const text = new TextEncoder();
  hashInto(h, new Uint8Array(bandBuf));
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
  for (const s of [JSON.stringify(canon(doc)), insetKey, srcBake, srcTerrain, srcShore, srcSastrugi, srcGroundTex, REVISION, String(FORMAT)]) hashInto(h, text.encode(s));
  return hex(h[0]) + hex(h[1]);
}

/** A separable Gaussian over a w x h grid (edges clamped), in place. */
function gauss2(a: Float32Array, w: number, h: number, sigma: number): void {
  const r = Math.ceil(sigma * 3);
  const k = new Float32Array(2 * r + 1);
  let ks = 0;
  for (let i = -r; i <= r; i++) ks += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= ks;
  const line = new Float32Array(Math.max(w, h));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) line[i] = a[j * w + i];
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let t = -r; t <= r; t++) s += k[t + r] * line[Math.min(w - 1, Math.max(0, i + t))];
      a[j * w + i] = s;
    }
  }
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) line[j] = a[j * w + i];
    for (let j = 0; j < h; j++) {
      let s = 0;
      for (let t = -r; t <= r; t++) s += k[t + r] * line[Math.min(h - 1, Math.max(0, j + t))];
      a[j * w + i] = s;
    }
  }
}

/**
 * The ground round a grown cut's inset, from the band (grow-band.bin's bytes) and the inset's shaped cut (its
 * heights with the lake's snow and the land's carving in them, and its raster's meta): what computeGrown's
 * GrownBaked says. Pure and seeded: the bake script and the live fallback make the same bytes.
 */
export function computeGrown(bandBuf: ArrayBuffer, doc: GrownDoc, inset: { heights: Float32Array; meta: Uint8Array; n: number; size: number }): GrownBaked {
  const B = doc.band;
  const cell = B.cell;
  const rects = B.rects;
  const total = rects.reduce((s, r) => s + r.nx * r.nz, 0);
  const H = new Float32Array(total);
  const SD = new Float32Array(total);
  const MB = new Uint8Array(total * 4);
  const base: number[] = [];
  let off = 0;
  let at = 0;
  const hs = (B.max_m - B.min_m) / 65535;
  for (const r of rects) {
    const n = r.nx * r.nz;
    base.push(at);
    const hb = new Uint16Array(bandBuf.slice(off, off + n * 2));
    const mb = new Uint8Array(bandBuf, off + n * 2, n * 4);
    off += n * 6;
    for (let s = 0; s < n; s++) {
      H[at + s] = B.min_m + hb[s] * hs;
      SD[at + s] = ((mb[s * 4] - 128) / 127) * B.shore_range_m;
    }
    MB.set(mb, at * 4);
    // the shore distance past its half-metre steps (a distance is near a plane at the shoreline: the smoothing keeps
    // where it crosses zero)
    gauss2(SD.subarray(at, at + n), r.nx, r.nz, SD_SIGMA / cell);
    at += n;
  }
  const dh = new Float32Array(total);
  // the lake's snow smoothed over the lake alone (a normalised Gaussian: the land's heights never reach into it)
  rects.forEach((r, k) => {
    const n = r.nx * r.nz;
    const b0 = base[k];
    const m = new Float32Array(n);
    const hm = new Float32Array(n);
    for (let s = 0; s < n; s++) {
      m[s] = SD[b0 + s] < 0 ? 1 : 0;
      hm[s] = m[s] * H[b0 + s];
    }
    gauss2(m, r.nx, r.nz, SNOW_SIGMA / cell);
    gauss2(hm, r.nx, r.nz, SNOW_SIGMA / cell);
    for (let s = 0; s < n; s++) if (SD[b0 + s] < 0 && m[s] > 1e-3) dh[b0 + s] = hm[s] / m[s] - H[b0 + s];
  });
  const [ax, az] = [doc.inset.x, doc.inset.z];
  const ih = doc.inset.size / 2;
  const inInset = (x: number, z: number) => Math.abs(x - ax) <= ih && Math.abs(z - az) <= ih;
  const wind = windToward(doc);
  const fr = frameOf(doc);

  // ---- the land's carving and form outside the inset: carveLand over a square about each rect's land, by place
  const regions: GrownRegion[] = [];
  const regionData: Uint8Array[] = [];
  let slopeSpan = 0;
  let rows = 0;
  let wMax = 0;
  rects.forEach((r, k) => {
    const b0 = base[k];
    let i0 = r.nx;
    let i1 = -1;
    let j0 = r.nz;
    let j1 = -1;
    for (let j = 0; j < r.nz; j++) {
      for (let i = 0; i < r.nx; i++) {
        if (SD[b0 + j * r.nx + i] <= 0.3 || inInset(r.x0 + i * cell, r.z0 + j * cell)) continue;
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
      }
    }
    if (i1 < 0) return;
    const pad = Math.round(2 / cell);
    i0 = Math.max(0, i0 - pad);
    j0 = Math.max(0, j0 - pad);
    i1 = Math.min(r.nx - 1, i1 + pad);
    j1 = Math.min(r.nz - 1, j1 + pad);
    // the square (samples on the band's own), its rows and columns past the rect taking the rect's edge
    const n = Math.max(i1 - i0, j1 - j0) + 1;
    const size = (n - 1) * cell;
    const cx = r.x0 + i0 * cell + size / 2;
    const cz = r.z0 + j0 * cell + size / 2;
    const heights = new Float32Array(n * n);
    const meta = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) {
      const jj = Math.min(r.nz - 1, j0 + j);
      for (let i = 0; i < n; i++) {
        const s = b0 + jj * r.nx + Math.min(r.nx - 1, i0 + i);
        const o = j * n + i;
        heights[o] = H[s];
        meta[o * 4] = Math.round(Math.min(255, Math.max(0, (SD[s] / 32) * 127 + 128)));
        meta[o * 4 + 1] = MB[s * 4 + 1];
        meta[o * 4 + 2] = MB[s * 4 + 2];
        meta[o * 4 + 3] = MB[s * 4 + 3];
      }
    }
    const before = heights.slice();
    // (its frame: the pine and the 60 m cut's centre where they lie from the square's centre, so every ridge, scoop
    // and drift crest is the one the inset has at that place)
    const carved = carveLand(heights, meta, n, size, wind, { pine: [fr.pine[0] - cx, fr.pine[1] - cz], origin: [fr.origin[0] - cx, fr.origin[1] - cz] });
    slopeSpan = carved.slopeSpan;
    for (let j = 0; j < n && j0 + j < r.nz; j++) {
      for (let i = 0; i < n && i0 + i < r.nx; i++) dh[b0 + (j0 + j) * r.nx + i0 + i] += heights[j * n + i] - before[j * n + i];
    }
    const packed = packForm(formField(heights, n, size, doc.wind_local_deg), n, carved);
    // the form at FORM_CELL over the land's box: each texel the mean of four bilinear reads of the carving's texels
    const M = carved.m;
    const dm = size / M;
    const rx0 = r.x0 + i0 * cell;
    const rz0 = r.z0 + j0 * cell;
    const nx = Math.round(((i1 - i0) * cell) / FORM_CELL) + 1;
    const nz = Math.round(((j1 - j0) * cell) / FORM_CELL) + 1;
    const data = new Uint8Array(nx * nz * 4);
    const acc = [0, 0, 0, 0];
    const read = (x: number, z: number) => {
      const u = Math.min(M - 1.001, Math.max(0, (x - (cx - size / 2)) / dm - 0.5));
      const v = Math.min(M - 1.001, Math.max(0, (z - (cz - size / 2)) / dm - 0.5));
      const a = Math.floor(u);
      const c = Math.floor(v);
      const tu = u - a;
      const tv = v - c;
      const o = (c * M + a) * 4;
      for (let q = 0; q < 4; q++) {
        acc[q] += (packed[o + q] * (1 - tu) + packed[o + 4 + q] * tu) * (1 - tv) + (packed[o + M * 4 + q] * (1 - tu) + packed[o + M * 4 + 4 + q] * tu) * tv;
      }
    };
    const e = FORM_CELL / 4;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = rx0 + i * FORM_CELL;
        const z = rz0 + j * FORM_CELL;
        acc.fill(0);
        read(x - e, z - e);
        read(x + e, z - e);
        read(x - e, z + e);
        read(x + e, z + e);
        for (let q = 0; q < 4; q++) data[(j * nx + i) * 4 + q] = Math.round(acc[q] / 4);
      }
    }
    regions.push({ x0: rx0, z0: rz0, nx, nz, row: rows });
    regionData.push(data);
    rows += nz + 2;
    wMax = Math.max(wMax, nx);
  });
  const form = new Uint8Array(Math.max(1, wMax) * Math.max(1, rows) * 4);
  for (let p = 0; p < form.length; p += 4) form.set([128, 128, 128, 128], p);
  regions.forEach((g, k) => {
    for (let j = 0; j < g.nz; j++) form.set(regionData[k].subarray(j * g.nx * 4, (j + 1) * g.nx * 4), ((g.row + j) * wMax + 0) * 4);
  });

  // ---- the inset's handover: its heights (the lake's snow on its ice, the land's carving) and its shore distance
  // against the band's along its border, smoothed along it, laid outward and faded over HAND_LAKE (HAND_LAND) metres
  const ni = inset.n;
  const ci = inset.size / (ni - 1);
  const insetAt = (k: 'h' | 'sd', x: number, z: number): number => {
    const fc = Math.min(ni - 1.001, Math.max(0, (x - ax + inset.size / 2) / ci));
    const fr2 = Math.min(ni - 1.001, Math.max(0, (z - az + inset.size / 2) / ci));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr2);
    const tc = fc - c0;
    const tr = fr2 - r0;
    const g = (i: number) => (k === 'h' ? inset.heights[i] : ((inset.meta[i * 4] - 128) / 127) * 32);
    const i = r0 * ni + c0;
    return (g(i) * (1 - tc) + g(i + 1) * tc) * (1 - tr) + (g(i + ni) * (1 - tc) + g(i + ni + 1) * tc) * tr;
  };
  const bandAt = (k: 'h' | 'sd', x: number, z: number): number | null => {
    const q = rects.findIndex((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
    if (q < 0) return null;
    const r = rects[q];
    const fc = Math.min(r.nx - 1.001, Math.max(0, (x - r.x0) / cell));
    const fr2 = Math.min(r.nz - 1.001, Math.max(0, (z - r.z0) / cell));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr2);
    const tc = fc - c0;
    const tr = fr2 - r0;
    const g = (i: number) => (k === 'h' ? H[i] + dh[i] : SD[i]);
    const i = base[q] + r0 * r.nx + c0;
    return (g(i) * (1 - tc) + g(i + 1) * tc) * (1 - tr) + (g(i + r.nx) * (1 - tc) + g(i + r.nx + 1) * tc) * tr;
  };
  // the border walked round (back, right, front, left), a band cell a step
  const side = doc.inset.size;
  const steps = Math.round(side / cell);
  const per = steps * 4;
  const along = (t: number): [number, number] => {
    const e2 = Math.floor(t / steps) % 4;
    const u = ((t % steps) / steps) * side;
    return e2 === 0 ? [ax - ih + u, az - ih] : e2 === 1 ? [ax + ih, az - ih + u] : e2 === 2 ? [ax + ih - u, az + ih] : [ax - ih, az + ih - u];
  };
  const dH = new Float32Array(per);
  const dS = new Float32Array(per);
  for (let t = 0; t < per; t++) {
    const [x, z] = along(t);
    const bh = bandAt('h', x, z);
    const bs = bandAt('sd', x, z);
    dH[t] = bh === null ? 0 : insetAt('h', x, z) - bh;
    dS[t] = bs === null ? 0 : insetAt('sd', x, z) - bs;
  }
  const smooth1 = (a: Float32Array): Float32Array => {
    const r = Math.ceil((HAND_SIGMA / cell) * 3);
    const s2 = 2 * (HAND_SIGMA / cell) ** 2;
    const out = new Float32Array(a.length);
    for (let t = 0; t < a.length; t++) {
      let s = 0;
      let w = 0;
      for (let q = -r; q <= r; q++) {
        const k2 = Math.exp(-(q * q) / s2);
        s += k2 * a[(t + q + a.length) % a.length];
        w += k2;
      }
      out[t] = s / w;
    }
    return out;
  };
  const dHs = smooth1(dH);
  const dSs = smooth1(dS);
  const tOf = (x: number, z: number): number => {
    const qx = Math.min(ax + ih, Math.max(ax - ih, x));
    const qz = Math.min(az + ih, Math.max(az - ih, z));
    // (the nearest point of the border: on the edge the point lies beyond; at a corner, the corner)
    let t: number;
    if (qz === az - ih && qx < ax + ih) t = (qx - (ax - ih)) / cell;
    else if (qx === ax + ih && qz < az + ih) t = steps + (qz - (az - ih)) / cell;
    else if (qz === az + ih && qx > ax - ih) t = 2 * steps + (ax + ih - qx) / cell;
    else t = 3 * steps + (az + ih - qz) / cell;
    return t;
  };
  const lerpLoop = (a: Float32Array, t: number) => {
    const t0 = Math.floor(t);
    const f = t - t0;
    return a[((t0 % per) + per) % per] * (1 - f) + a[(((t0 + 1) % per) + per) % per] * f;
  };
  const sdOut = new Int16Array(total);
  const dhOut = new Int16Array(total);
  rects.forEach((r, k) => {
    for (let j = 0; j < r.nz; j++) {
      const z = r.z0 + j * cell;
      for (let i = 0; i < r.nx; i++) {
        const x = r.x0 + i * cell;
        const s = base[k] + j * r.nx + i;
        let h = dh[s];
        let sd = SD[s];
        const dx = Math.max(ax - ih - x, 0, x - (ax + ih));
        const dz = Math.max(az - ih - z, 0, z - (az + ih));
        const d = Math.hypot(dx, dz);
        if (d > 0 && d < HAND_LAKE) {
          const t = tOf(x, z);
          const landK = Math.min(1, Math.max(0, (sd + 1) / 2));
          const reach = HAND_LAKE + (HAND_LAND - HAND_LAKE) * landK;
          const u = Math.min(1, d / reach);
          const w = 1 - u * u * (3 - 2 * u);
          h += lerpLoop(dHs, t) * w;
          sd += lerpLoop(dSs, t) * w;
        }
        dhOut[s] = Math.round(Math.min(32767, Math.max(-32767, h * 1000)));
        sdOut[s] = Math.round(Math.min(32767, Math.max(-32767, sd * 100)));
      }
    }
  });
  return { dh: dhOut, sd: sdOut, form: { w: Math.max(1, wMax), h: Math.max(1, rows), cell: FORM_CELL, slopeSpan, regions, data: form } };
}
