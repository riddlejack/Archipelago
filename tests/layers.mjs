// Are the smaller copies of the names that came in one frame made by the page, whole and in the right layers, and with no drawing pass?
//   node --experimental-strip-types --no-warnings tests/layers.mjs
import assert from 'node:assert/strict';
import { halved, layerByLayer } from '../viewer/src/layers.ts';

globalThis.location = { search: '' };
const W = 640, H = 80, LEVELS = 10, LAYERS = 8, sent = [], on = { format: 'r8unorm', width: W, height: H, mipLevelCount: LEVELS };
const backend = {
  isWebGPUBackend: true,
  device: { queue: { writeTexture: (to, data, how, size) => sent.push({ ...to, data, ...how, size }) }, createCommandEncoder() { throw new Error('the card was asked to draw them'); } },
  textureUtils: { _getPassUtils: () => ({ getTransferPipeline() {}, mipmapSampler: {}, noFlipUniformBuffer: {} }) },
  get: () => ({ texture: on }), updateTexture() {}, generateMipmaps() { throw new Error('all of them were made anew'); },
};
layerByLayer({ backend });
const data = new Uint8Array(W * H * LAYERS), t = { isDataArrayTexture: true, layerUpdates: new Set([5, 1, 2]), userData: { blank: true }, image: { data, width: W, height: H, depth: LAYERS } };
for (const [l, v] of [[1, 40], [2, 90], [5, 200]]) data.fill(v, l * W * H, (l + 1) * W * H);
backend.updateTexture(t, {}); backend.generateMipmaps(t);

assert.equal(sent.length, 2 * (LEVELS - 1), 'layers 1 and 2 go together, 5 by itself');
for (const s of sent) {
  const w = Math.max(1, W >> s.mipLevel), h = Math.max(1, H >> s.mipLevel), many = s.origin[2] === 1 ? 2 : 1;
  assert.deepEqual([s.size, s.bytesPerRow, s.rowsPerImage, s.data.length], [[w, h, many], w, h, w * h * many]);
  assert.deepEqual([...new Set(s.data)], many === 2 ? [40, 90] : [200], `level ${s.mipLevel} of layer ${s.origin[2]}`);
}
// a spot is the mean of the four it covers, and of what lies between them where a side is odd
assert.deepEqual([...halved(Uint8Array.from([0, 100, 20, 40, 100, 200, 60, 80]), 4, 2, 1)], [100, 50]);
assert.deepEqual([...halved(Uint8Array.from([10, 20, 60]), 3, 1, 1)], [20]);
assert.deepEqual([...halved(Uint8Array.from([0, 10, 20, 30, 40]), 1, 5, 1)], [8, 33]);
console.log('layers: the smaller copies are right');
