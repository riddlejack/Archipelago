// The kit's library as the island holds it (kit.json's `bytes`: every level's arrays at kit.json's offsets), decoded
// from the two files bake_kit.mjs sends (kit.bin the coarse level, fine.bin the fine; each level's arrays through
// meshoptimizer's codecs, then gzip). site/src/islands/australia/kit-lib.ts does the same in the workers.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

export async function readHeld(dir, site) {
  const { MeshoptDecoder } = createRequire(join(site, 'package.json'))('meshoptimizer');
  await MeshoptDecoder.ready;
  const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8'));
  const files = kit.sent.files.map((f) => new Uint8Array(gunzipSync(readFileSync(join(dir, f)))));
  const held = new Uint8Array(kit.bytes);
  for (const sc of kit.scans) for (const lv of sc.levels) {
    const src = files[lv.sent.file];
    const sub = ([o, n]) => src.subarray(o, o + n);
    const p8 = new Int16Array(lv.verts * 4);
    MeshoptDecoder.decodeVertexBuffer(new Uint8Array(p8.buffer), lv.verts, 8, sub(lv.sent.pos));
    const pos = new Int16Array(held.buffer, lv.pos, lv.verts * 3);
    for (let i = 0; i < lv.verts; i++) (pos[i * 3] = p8[i * 4]), (pos[i * 3 + 1] = p8[i * 4 + 1]), (pos[i * 3 + 2] = p8[i * 4 + 2]);
    MeshoptDecoder.decodeVertexBuffer(held.subarray(lv.uv, lv.uv + lv.verts * 4), lv.verts, 4, sub(lv.sent.uv));
    MeshoptDecoder.decodeIndexSequence(held.subarray(lv.index, lv.index + lv.tris * 12), lv.tris * 3, 4, sub(lv.sent.index));
    held.set(sub(lv.sent.cols), lv.cols);
  }
  return { kit, held };
}
