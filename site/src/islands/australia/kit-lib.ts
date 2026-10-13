// The kit's library in a worker (round seven, r7-download): cliff/kit-worker.ts and stacks/kit-worker.ts both take it
// from here. pipeline/australia_rock/kit/bake_kit.mjs sends it in two files, each level's arrays through
// meshoptimizer's codecs and then gzip: kit.bin the coarse level (what the island lays and draws before the reveal),
// fine.bin the fine level (asked for only within the kit's NEAR of the eye). The library is held as before (one
// buffer, every level's positions, uvs, indices and columns at kit.json's offsets: round six's kit.bin byte for byte),
// so the layings read it as they did; the fine level's part stays zero until fine() has brought it in.
//
// The coarse file is fetched and decoded at once; the fine one when the worker calls fine() (after its laying, so it
// does not share the line with what the reveal waits for), once: a laying that needs the fine level awaits it.
// `?kitdl=0` (the lab's state before) asks for it at once. The second worker's requests come from the HTTP cache.
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

interface SentLevel { verts: number; tris: number; pos: number; uv: number; index: number; cols: number; sent: { file: number; pos: [number, number]; uv: [number, number]; index: [number, number]; cols: [number, number] } }
export interface KitLibMeta { q: number; bytes: number; sent: { files: string[]; bytes?: number[] }; scans: { levels: SentLevel[] }[] }

const gunzip = async (r: Response): Promise<Uint8Array> => {
  if (!r.ok) throw new Error(`${r.url}: ${r.status}`);
  return new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};

/** Decode one file's levels into the held library. */
function decode(kit: KitLibMeta, held: Uint8Array, file: number, src: Uint8Array): void {
  // a copy of site/public whose library files predate this kit.json (a worktree or review copy filled before main
  // 25f03234) would otherwise fail in the codec as "Malformed buffer data"
  const want = kit.sent.bytes?.[file];
  if (want !== undefined && src.byteLength !== want) {
    throw new Error(`${kit.sent.files[file]} is ${src.byteLength} bytes unpacked, kit.json says ${want}: copy kit.bin, fine.bin, diff.webp and nor.webp from main's site/public/_islands/australia/kit/`);
  }
  const sub = ([o, n]: [number, number]): Uint8Array => src.subarray(o, o + n);
  for (const sc of kit.scans) for (const lv of sc.levels) {
    if (lv.sent.file !== file) continue;
    const p8 = new Int16Array(lv.verts * 4);
    MeshoptDecoder.decodeVertexBuffer(new Uint8Array(p8.buffer), lv.verts, 8, sub(lv.sent.pos));
    const pos = new Int16Array(held.buffer, held.byteOffset + lv.pos, lv.verts * 3);
    for (let i = 0; i < lv.verts; i++) (pos[i * 3] = p8[i * 4]), (pos[i * 3 + 1] = p8[i * 4 + 1]), (pos[i * 3 + 2] = p8[i * 4 + 2]);
    MeshoptDecoder.decodeVertexBuffer(held.subarray(lv.uv, lv.uv + lv.verts * 4), lv.verts, 4, sub(lv.sent.uv));
    MeshoptDecoder.decodeIndexSequence(held.subarray(lv.index, lv.index + lv.tris * 12), lv.tris * 3, 4, sub(lv.sent.index));
    held.set(sub(lv.sent.cols), lv.cols);
  }
}

/** The library: kit.json, the held bytes with the coarse level in, and fine(), which brings the fine level in (once). */
export async function loadKitLib<M>(base: string, fineNow = false): Promise<{ kit: M; bytes: Uint8Array; fine: () => Promise<void>; ms: { fetch: number; decode: number } }> {
  const t0 = performance.now();
  const kitP = fetch(`${base}/kit.json`).then((r) => r.json() as Promise<KitLibMeta>);
  const coarseP = fetch(`${base}/kit.bin`).then(gunzip);
  let fineBytes: Promise<Uint8Array> | null = null;
  const fineFetch = (): Promise<Uint8Array> => (fineBytes ??= kitP.then((k) => fetch(`${base}/${k.sent.files[1]}`)).then(gunzip));
  if (fineNow) void fineFetch();
  const [kit, coarse] = await Promise.all([kitP, coarseP, MeshoptDecoder.ready]);
  const t1 = performance.now();
  const bytes = new Uint8Array(kit.bytes);
  decode(kit, bytes, 0, coarse);
  let fineDone: Promise<void> | null = null;
  const fine = (): Promise<void> => (fineDone ??= fineFetch().then((b) => decode(kit, bytes, 1, b)));
  if (fineNow) await fine();
  return { kit: kit as unknown as M, bytes, fine, ms: { fetch: t1 - t0, decode: performance.now() - t1 } };
}
