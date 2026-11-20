// The stacks' and the rubble's meshes, baked once per cut into a file, so a visit fetches them instead of lofting
// them at mount (1.0 s of the main thread in round two; ISLANDS.md 12: the whole island within 2 s). generate.ts is
// the source: the bake runs that very code under node and stores what it made; the mount runs it live only when the
// file is missing or stale (slower, never wrong; the console says so once).
//
//   the file      /_islands/australia/stacks/<cut>.bake.bin, gzip (served as plain bytes and gunzipped as it
//                 arrives); inside, a header (its key, the context it was made in, each part's counts, ranges,
//                 colliders, report), then each part's buffers: positions and the paint as 16-bit steps over each
//                 channel's own range (6 mm over the stacks' 400 m; a thousandth of a bed), normals octahedral in two
//                 16-bit numbers, the index as zigzag steps from the one before; every channel as steps from the
//                 vertex before, in byte planes (so gzip finds the runs); the green's places as floats
//   the key       a hash of the cut's heights as the engine reads them, the survey, his photograph's numbers, the
//                 source text of every file that makes the meshes (generate.ts, loft.ts, blocks.ts, crease.ts,
//                 camera.ts, this one); the context (the sun's direction, the sea's still level, the datum, the
//                 slab's size) is stored and compared: a re-cut, an edit to any of those files or another sun and
//                 the file is not used
//   made by       node pipeline/australia_rock/bake_stacks.mjs [lookout|near|lookout-shape]   (all by default; it
//                 bundles this file with esbuild, runs it under node, and checks the file reads back)
//   variants      (the cliff lane, November 20) ?wallshape=1 on the lookout cut lays lookout/heights-shape.bin
//                 (wallshape.ts), so the key differs from lookout.bake.bin's and the stacks would loft live (about a
//                 second before the sea's first hold). Under that switch the file is <cut>-shape.bake.bin, baked on
//                 those heights (bake_stacks.mjs lookout-shape); the key still decides whether it is used
//   lab           ?bake=off lofts live; ?bake=check lofts live as well and compares the two, quantised the same way,
//                 byte for byte (console.info)
import type { CameraCollider, IslandContext } from '../../types';
import { generateRubble, generateStacks, type Part } from './generate';
import type { Creased } from './crease';
import srcBake from './bake.ts?raw';
import srcBlocks from './blocks.ts?raw';
import srcCamera from './camera.ts?raw';
import srcCrease from './crease.ts?raw';
import srcGenerate from './generate.ts?raw';
import srcLoft from './loft.ts?raw';
import srcPhoto from './photo.json?raw';
import srcLookout from '../lookout/stacks.json?raw';
import srcNear from '../near/stacks.json?raw';

const FORMAT = 1;
const MAGIC = 0x31425341; // 'ASB1' little-endian

/** What the meshes were made in, beside the key: compared at mount (a tolerance for the floats). */
export interface BakeEnv { cut: string; sun: [number, number, number]; level: number; datum: number; slab: [number, number] }
export interface Baked { key: string; env: BakeEnv; stacks: Part; rubble: Part | null }

interface PartHead {
  vertices: number;
  indices: number;
  green: number;
  /** lo and hi of each channel: pos 3, tint 3, shade 4, mark 4 */
  ranges: number[];
  colliders: CameraCollider[];
  stacks: Part['stacks'];
  leftovers: number[][];
}

// ------------------------------------------------------------------ the key
/** cyrb53 over 32-bit words (two lanes), as hex. */
function hashWords(words: Uint32Array, h1 = 0xdeadbeef, h2 = 0x41c6ce57): [number, number] {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    h1 = Math.imul(h1 ^ w, 2654435761);
    h2 = Math.imul(h2 ^ w, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return [h1 >>> 0, h2 >>> 0];
}
function hashText(s: string, seed: [number, number]): [number, number] {
  const b = new TextEncoder().encode(s.replace(/\r\n/g, '\n'));
  const w = new Uint32Array(Math.ceil(b.length / 4) + 1);
  new Uint8Array(w.buffer).set(b);
  w[w.length - 1] = b.length;
  return hashWords(w, seed[0], seed[1]);
}

/** The key of a cut's meshes: its heights as the engine reads them (world y, float32), the survey, the code. */
export function bakeKey(cut: string, heights: Float32Array): string {
  let h = hashWords(new Uint32Array(heights.buffer, heights.byteOffset, heights.length), FORMAT, 0x1234);
  for (const s of [cut, srcBake, srcBlocks, srcCamera, srcCrease, srcGenerate, srcLoft, srcPhoto, cut === 'near' ? srcNear : srcLookout]) h = hashText(s, h);
  return h[0].toString(16).padStart(8, '0') + h[1].toString(16).padStart(8, '0');
}

export function envOf(ctx: IslandContext): BakeEnv {
  const d = ctx.sunDirection;
  return {
    cut: ctx.query.get('cut') === 'near' ? 'near' : 'lookout',
    sun: [d.x, d.y, d.z],
    level: ctx.water?.level ?? 0,
    datum: ctx.def.datum ?? ctx.def.heights!.meta.sea_level_m ?? 0,
    slab: [ctx.slab.width, ctx.slab.depth],
  };
}

function sameEnv(a: BakeEnv, b: BakeEnv): boolean {
  const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-6;
  return a.cut === b.cut && a.sun.every((v, i) => near(v, b.sun[i])) && near(a.level, b.level) && near(a.datum, b.datum) && near(a.slab[0], b.slab[0]) && near(a.slab[1], b.slab[1]);
}

// ------------------------------------------------------------------ the container
const CHANNELS: [keyof Creased, number][] = [['pos', 3], ['tint', 3], ['shade', 4], ['mark', 4]];

function quantise(m: Creased): { ranges: number[]; q: Uint16Array[]; nor: Int16Array; index: Uint32Array } {
  const n = m.pos.length / 3;
  const ranges: number[] = [];
  const q: Uint16Array[] = [];
  for (const [name, w] of CHANNELS) {
    const src = m[name] as Float32Array;
    const out = new Uint16Array(n * w);
    for (let c = 0; c < w; c++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = c; i < src.length; i += w) {
        const v = src[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (!(hi > lo)) hi = lo + 1;
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      ranges.push(lo, hi);
      const k = 65535 / (hi - lo);
      for (let i = c; i < src.length; i += w) out[i] = Math.round((src[i] - lo) * k);
    }
    q.push(out);
  }
  // normals: octahedral, two signed 16-bit numbers
  const nor = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    let x = m.nor[3 * i];
    let y = m.nor[3 * i + 1];
    const z = m.nor[3 * i + 2];
    const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    x /= s;
    y /= s;
    if (z < 0) {
      const ox = x;
      x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
      y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
    }
    nor[2 * i] = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
    nor[2 * i + 1] = Math.round(Math.max(-1, Math.min(1, y)) * 32767);
  }
  // the index as zigzag steps from the one before
  const index = new Uint32Array(m.index.length);
  let prev = 0;
  for (let i = 0; i < m.index.length; i++) {
    const d = m.index[i] - prev;
    prev = m.index[i];
    index[i] = d >= 0 ? d * 2 : -d * 2 - 1;
  }
  return { ranges, q, nor, index };
}

const pad4 = (n: number): number => (n + 3) & ~3;

/** 16-bit channels (w to a vertex) as steps from the vertex before, split into a low-byte and a high-byte plane. */
function planes16(v: Uint16Array | Int16Array, w: number): Uint8Array {
  const u = new Uint16Array(v.buffer, v.byteOffset, v.length);
  const n = u.length;
  const out = new Uint8Array(2 * n);
  for (let i = 0; i < n; i++) {
    const d = (u[i] - (i >= w ? u[i - w] : 0)) & 0xffff;
    out[i] = d & 0xff;
    out[n + i] = d >>> 8;
  }
  return out;
}
function unplanes16(b: Uint8Array, n: number, w: number): Uint16Array {
  const u = new Uint16Array(n);
  for (let i = 0; i < n; i++) u[i] = ((i >= w ? u[i - w] : 0) + (b[i] | (b[n + i] << 8))) & 0xffff;
  return u;
}
/** 32-bit numbers as four byte planes. */
function planes32(u: Uint32Array): Uint8Array {
  const n = u.length;
  const out = new Uint8Array(4 * n);
  for (let i = 0; i < n; i++) {
    const v = u[i];
    out[i] = v & 0xff;
    out[n + i] = (v >>> 8) & 0xff;
    out[2 * n + i] = (v >>> 16) & 0xff;
    out[3 * n + i] = v >>> 24;
  }
  return out;
}
function unplanes32(b: Uint8Array, n: number): Uint32Array {
  const u = new Uint32Array(n);
  for (let i = 0; i < n; i++) u[i] = (b[i] | (b[n + i] << 8) | (b[2 * n + i] << 16) | (b[3 * n + i] << 24)) >>> 0;
  return u;
}

/** The file's plain bytes (the node bake gzips them). */
export function encodeBake(b: Baked): Uint8Array {
  const parts = [b.stacks, b.rubble];
  const qs = parts.map((p) => (p ? quantise(p.mesh) : null));
  const heads = parts.map((p, i): PartHead | null => (p ? { vertices: p.mesh.pos.length / 3, indices: p.mesh.index.length, green: p.green.length, ranges: qs[i]!.ranges, colliders: p.colliders, stacks: p.stacks, leftovers: p.leftovers } : null));
  const head = new TextEncoder().encode(JSON.stringify({ key: b.key, env: b.env, stacks: heads[0], rubble: heads[1] }));
  const sections: ArrayBufferView[] = [];
  parts.forEach((p, i) => {
    if (!p) return;
    const q = qs[i]!;
    sections.push(...q.q.map((v, k) => planes16(v, CHANNELS[k][1])), planes16(q.nor, 2), planes32(q.index), new Float32Array(p.green));
  });
  let size = 12 + pad4(head.length);
  for (const s of sections) size += pad4(s.byteLength);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, FORMAT, true);
  dv.setUint32(8, head.length, true);
  out.set(head, 12);
  let o = 12 + pad4(head.length);
  for (const s of sections) {
    out.set(new Uint8Array(s.buffer, s.byteOffset, s.byteLength), o);
    o += pad4(s.byteLength);
  }
  return out;
}

/** The file read back (null if it is not this format or not this key). `bytes` must start 4-aligned. */
export function decodeBake(bytes: Uint8Array, key: string | null): Baked | null {
  if (bytes.byteLength < 12 || bytes.byteOffset % 4) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== FORMAT) return null;
  const hl = dv.getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + hl))) as { key: string; env: BakeEnv; stacks: PartHead; rubble: PartHead | null };
  if (key !== null && head.key !== key) return null;
  let o = bytes.byteOffset + 12 + pad4(hl);
  const take = <T extends Uint8Array | Float32Array>(C: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number): T => {
    const v = new C(bytes.buffer as ArrayBuffer, o, n);
    o += pad4(n * C.BYTES_PER_ELEMENT);
    return v;
  };
  const part = (h: PartHead | null): Part | null => {
    if (!h) return null;
    const n = h.vertices;
    const mesh = {} as Creased;
    let r = 0;
    for (const [name, w] of CHANNELS) {
      const q = unplanes16(take(Uint8Array, 2 * n * w), n * w, w);
      const out = new Float32Array(n * w);
      for (let c = 0; c < w; c++, r += 2) {
        const lo = h.ranges[r];
        const k = (h.ranges[r + 1] - lo) / 65535;
        for (let i = c; i < out.length; i += w) out[i] = lo + q[i] * k;
      }
      (mesh as unknown as Record<string, Float32Array>)[name] = out;
    }
    const on = new Int16Array(unplanes16(take(Uint8Array, 4 * n), 2 * n, 2).buffer);
    const nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let x = on[2 * i] / 32767;
      let y = on[2 * i + 1] / 32767;
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) {
        const ox = x;
        x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
        y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
      }
      const l = Math.hypot(x, y, z) || 1;
      nor[3 * i] = x / l;
      nor[3 * i + 1] = y / l;
      nor[3 * i + 2] = z / l;
    }
    mesh.nor = nor;
    const zi = unplanes32(take(Uint8Array, 4 * h.indices), h.indices);
    const index = new Uint32Array(h.indices);
    let prev = 0;
    for (let i = 0; i < zi.length; i++) {
      const z = zi[i];
      prev += z & 1 ? -((z + 1) >>> 1) : z >>> 1;
      index[i] = prev;
    }
    mesh.index = index;
    const green = Array.from(take(Float32Array, h.green));
    return { mesh, colliders: h.colliders, green, stacks: h.stacks, leftovers: h.leftovers };
  };
  const stacks = part(head.stacks);
  if (!stacks) return null;
  return { key: head.key, env: head.env, stacks, rubble: part(head.rubble) };
}

/** Everything the bake holds, made live (the node bake calls this; so does ?bake=check). */
export function computeBake(ctx: IslandContext): Baked {
  return { key: bakeKey(envOf(ctx).cut, ctx.heightfield!.y), env: envOf(ctx), stacks: generateStacks(ctx), rubble: generateRubble(ctx) };
}

// ------------------------------------------------------------------ at mount
let told = false;
const tell = (s: string): void => {
  if (told) return;
  told = true;
  console.info(`australia stacks: ${s}; lofting them live`);
};

const loading = new WeakMap<IslandContext, Promise<Baked | null>>();

/** The cut's bake, fetched once per mount (stacks.ts and rubble.ts share it); null if missing, stale or ?bake=off. */
export function bakedFor(ctx: IslandContext): Promise<Baked | null> {
  let p = loading.get(ctx);
  if (!p) {
    p = load(ctx);
    loading.set(ctx, p);
  }
  return p;
}

const BASE = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/stacks`;

/** The file's name for this mount: the cut's, or under ?wallshape=1 on the lookout cut the lowered clifftop's
 *  (wallshape.ts's own test; read from the query here, as this file also runs under node in the bake). */
export function bakeName(cut: string, query: URLSearchParams): string {
  return cut === 'lookout' && query.get('wallshape') === '1' ? 'lookout-shape' : cut;
}

async function load(ctx: IslandContext): Promise<Baked | null> {
  const mode = ctx.query.get('bake') ?? '';
  if (mode === 'off' || !ctx.heightfield || ctx.heightfield.windows.length) return null;
  const env = envOf(ctx);
  const url = `${BASE}/${bakeName(env.cut, ctx.query)}.bake.bin`;
  let bytes: Uint8Array;
  try {
    if (typeof DecompressionStream === 'undefined') return tell('this browser cannot gunzip the bake'), null;
    const r = await fetch(url);
    if (!r.ok || !r.body) return tell(`no bake at ${url}`), null;
    bytes = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (e) {
    return tell(`the bake at ${url} could not be read (${(e as Error).message})`), null;
  }
  const t0 = performance.now();
  const key = bakeKey(env.cut, ctx.heightfield.y);
  const b = decodeBake(bytes, key);
  if (!b) return tell(`the bake at ${url} is stale (its cut or its code changed)`), null;
  if (!sameEnv(b.env, env)) return tell(`the bake at ${url} was made under another sun, sea level or slab`), null;
  const ms = performance.now() - t0;
  if (mode === 'check') {
    // the live meshes through the same 16-bit steps, beside the file's, number for number; the fit's report beside it
    const live = decodeBake(encodeBake({ ...computeBake(ctx), env: b.env }), null)!;
    let diff = 0;
    let worst = 0;
    for (const k of ['stacks', 'rubble'] as const) {
      const x = live[k]?.mesh;
      const y = b[k]?.mesh;
      if (!x || !y) { diff += x === y ? 0 : 1; continue; }
      for (const c of ['pos', 'nor', 'tint', 'shade', 'mark', 'index'] as const) {
        if (x[c].length !== y[c].length) { diff += Math.abs(x[c].length - y[c].length) + 1; continue; }
        for (let i = 0; i < x[c].length; i++) if (x[c][i] !== y[c][i]) { diff++; worst = Math.max(worst, Math.abs(x[c][i] - y[c][i])); }
      }
    }
    const report = JSON.stringify(live.stacks.stacks) === JSON.stringify(b.stacks.stacks);
    (globalThis as unknown as { __stacksBakeCheck: unknown }).__stacksBakeCheck = { diff, worst, report };
    console.info(`australia stacks: ?bake=check: the file's meshes ${diff === 0 ? 'are' : 'are NOT'} the live ones (${diff} numbers differ, by ${worst} at most); the fit's report ${report ? 'is' : 'is not'} the same`);
  }
  (b as Baked & { decodeMs?: number }).decodeMs = ms;
  return b;
}
