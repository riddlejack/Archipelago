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
//                   with the file's, byte for byte (console.info)
import { DataUtils, REVISION } from 'three/webgpu';
import { fieldKey, formField, useBaked } from './ground-tex';
import { shapeLake } from './shore';
import { carvedFor, packForm } from './snow-sastrugi';
import { frameOf, windToward, type CutDoc } from './terrain';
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

type Typed = Float32Array | Float64Array | Uint8Array | Uint16Array | Uint32Array | Int32Array;
const KINDS: Record<string, new (b: ArrayBuffer, o: number, n: number) => Typed> = {
  f32: Float32Array, f64: Float64Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array,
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
const STRIDE: Record<string, number> = { f32: 4, f64: 8, u8: 4, u16: 8, u32: 4, i32: 4 };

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
export function encodeBake(key: string, b: Baked): Uint8Array {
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
export function decodeBake(bytes: Uint8Array, key: string): Baked | null {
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
  return join(head.value, parts) as Baked;
}

let told = false;
/** Once a page: why the bake is not used (the island mounts all the same, computing it live). */
function tell(why: string): void {
  if (told) return;
  told = true;
  console.info(`abisko: ${why}; computing the ground live (node pipeline/island_abisko_bake.mjs bakes it)`);
}

/** The lab's ?bake= (off, check), or '' */
export function bakeMode(): string {
  return typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('bake') ?? '');
}

/** The bake's file for a cut's raster, fetched and gunzipped (null if there is none or it cannot be read). */
export async function fetchBake(binUrl: string): Promise<Uint8Array | null> {
  if (bakeMode() === 'off') return null;
  const url = binUrl.replace(/\.bin$/, '.bake.bin');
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
export function openBake(file: Uint8Array | null, buf: ArrayBuffer, doc: CutDoc): Baked | null {
  if (!file) return null;
  const b = decodeBake(file, cutKey(buf, doc));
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
