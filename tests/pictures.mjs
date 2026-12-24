// Are the smaller copies of a picture what they should be? They are drawn without bundles, which hang the card in Safari's engine (mips.ts),
// and must be to the last bit what three.js makes of them. So must those of a picture of many layers that is filled one layer at a time, where
// only the layer that changed gets them (layers.ts). And do lists of numbers reach the card whole when they are sent after their buffer (buffers.ts)?
//   node tests/pictures.mjs          (after npm ci in viewer/)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url));
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) {
  for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }
}
const { build } = createRequire(`${viewer}package.json`)('esbuild');
const code = (await build({
  stdin: { contents: "import * as THREE from 'three/webgpu'; import { plainMips } from './src/mips'; import { layerByLayer } from './src/layers'; import { sentAfter } from './src/buffers'; Object.assign(window, { THREE, plainMips, layerByLayer, sentAfter });", resolveDir: viewer, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'esnext',
})).outputFiles[0].text;

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'] });
async function sent(query) {
  const page = await browser.newPage();
  await page.route('http://localhost/**', (r) => r.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
  await page.goto(`http://localhost/?${query}`);
  await page.addScriptTag({ content: code });
  const got = await page.evaluate(async () => {
    const r = new THREE.WebGPURenderer({ canvas: document.querySelector('canvas') }), sums = {}, W = 256, H = 128;
    await r.init();
    const device = r.backend.device, wrong = [];
    device.onuncapturederror = (e) => wrong.push(e.error.message);
    layerByLayer(r);
    plainMips(r);
    // lists of every length and kind, a long one before short ones
    let opened = 0;
    const range = GPUBuffer.prototype.getMappedRange;
    GPUBuffer.prototype.getMappedRange = function (...a) { opened++; return range.apply(this, a); };
    sentAfter(device);
    const lists = [new Float32Array(300000), new Float32Array(9), new Uint16Array(7), new Uint8Array(12), new Uint32Array(40000), new Uint16Array(65), new Float32Array(1)], held = [];
    for (const [k, l] of lists.entries()) {
      for (let i = 0; i < l.length; i++) l[i] = (i * 7919 + k * 31 + 1) % 60000;
      const a = new THREE.BufferAttribute(l, l instanceof Uint8Array ? 4 : 1);
      r.backend.attributeUtils.createAttribute(a, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
      held.push(r.backend.get(a).buffer);
    }
    const asked = opened; // (three.js spreads out what is shorter than four bytes, so that only has to be the same both ways)
    for (const [k, b] of held.entries()) {
      const to = device.createBuffer({ size: b.size, usage: 9 }), e = device.createCommandEncoder();
      e.copyBufferToBuffer(b, 0, to, 0, b.size);
      device.queue.submit([e.finish()]);
      await to.mapAsync(1);
      const sum = await crypto.subtle.digest('SHA-256', to.getMappedRange().slice(0, lists[k].byteLength)), own = await crypto.subtle.digest('SHA-256', lists[k]);
      const [there, here] = [sum, own].map((q) => [...new Uint8Array(q)].map((b) => b.toString(16).padStart(2, '0')).join(''));
      if (lists[k].BYTES_PER_ELEMENT === 4 && there !== here) wrong.push(`list ${k} did not arrive as it was`);
      sums[`list ${k}, ${lists[k].constructor.name} of ${lists[k].length}`] = there;
    }
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d');
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgb(${i * 4},${255 - i * 3},${(i * 37) % 256})`; g.fillRect((i * 31) % W, (i * 17) % H, 60, 30); }
    for (const kind of ['canvas', 'bitmap']) for (const flipY of [true, false]) for (const colorSpace of ['srgb', '']) {
      const t = Object.assign(new THREE.Texture(kind === 'canvas' ? cv : await createImageBitmap(cv, { colorSpaceConversion: 'none' })), { flipY, colorSpace, needsUpdate: true });
      r.initTexture(t);
      const texture = r.backend.get(t).texture, all = [];
      for (let mipLevel = 0; mipLevel < texture.mipLevelCount; mipLevel++) {
        const w = Math.max(1, W >> mipLevel), h = Math.max(1, H >> mipLevel), buffer = device.createBuffer({ size: 1024 * h, usage: 9 }), e = device.createCommandEncoder(); // MAP_READ | COPY_DST
        e.copyTextureToBuffer({ texture, mipLevel }, { buffer, bytesPerRow: 1024 }, [w, h, 1]);
        device.queue.submit([e.finish()]);
        await buffer.mapAsync(1);
        const px = new Uint8Array(buffer.getMappedRange());
        for (let y = 0; y < h; y++) all.push(...px.subarray(y * 1024, y * 1024 + w * 4));
      }
      const sum = await crypto.subtle.digest('SHA-256', new Uint8Array(all));
      sums[`${kind}, ${flipY ? 'flipped' : 'as it is'}, ${colorSpace || 'plain'}`] = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // five layers, empty at first; then two are filled, then one of them anew
    const S = 64, bytes = new Uint8Array(S * S * 4 * 5), many = Object.assign(new THREE.DataArrayTexture(bytes, S, S, 5), { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: 'srgb', needsUpdate: true });
    many.userData.blank = true;
    r.initTexture(many);
    let passes = 0;
    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    GPUCommandEncoder.prototype.beginRenderPass = function (d) { passes++; return begin.call(this, d); };
    for (const [layer, k] of [[1, 3], [4, 7], [1, 11]]) {
      for (let i = 0; i < S * S * 4; i++) bytes[layer * S * S * 4 + i] = (i * k + (i >> 6) * 5) % 256;
      many.addLayerUpdate(layer);
      many.needsUpdate = true;
      r.initTexture(many);
    }
    GPUCommandEncoder.prototype.beginRenderPass = begin;
    const texture = r.backend.get(many).texture;
    for (let layer = 0; layer < 5; layer++) {
      const all = [];
      for (let mipLevel = 0; mipLevel < texture.mipLevelCount; mipLevel++) {
        const w = S >> mipLevel, buffer = device.createBuffer({ size: 256 * w, usage: 9 }), e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture, mipLevel, origin: [0, 0, layer] }, { buffer, bytesPerRow: 256 }, [w, w, 1]);
        device.queue.submit([e.finish()]);
        await buffer.mapAsync(1);
        const px = new Uint8Array(buffer.getMappedRange());
        for (let y = 0; y < w; y++) all.push(...px.subarray(y * 256, y * 256 + w * 4));
      }
      const sum = await crypto.subtle.digest('SHA-256', new Uint8Array(all));
      sums[`layer ${layer} of 5, ${layer === 1 || layer === 4 ? 'filled by itself' : 'left empty'}`] = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return { sums, wrong, passes, asked };
  });
  await page.close();
  return got;
}
const [theirs, ours] = [await sent('mips=bundles&layers=all&buffers=mapped'), await sent('buffers=sent')];
await browser.close();
let bad = 0;
for (const w of [...theirs.wrong, ...ours.wrong]) { bad++; console.log('WRONG', w); }
for (const [k, v] of Object.entries(theirs.sums)) { const same = ours.sums[k] === v; if (!same) bad++; console.log(same ? 'same ' : 'OTHER', k); }
if (new Set(Object.values(theirs.sums)).size < 4) { bad++; console.log('WRONG: flipping or color changed nothing, so this proves nothing'); }
console.log(`passes for three changes of one layer: ${ours.passes}, of all layers: ${theirs.passes}`);
if (ours.passes !== 18) { bad++; console.log('WRONG: more than the layer that changed was made smaller'); }
if (ours.asked || !theirs.asked) { bad++; console.log(`WRONG: ${ours.asked} buffers opened to the page where none should be, ${theirs.asked} by three.js`); }
process.exit(bad ? 1 : 0);
