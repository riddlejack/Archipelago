// Do pictures reach the graphics card as they are, whichever way they are sent? In Safari the page writes them there itself (by-hand.ts),
// and the smaller copies are drawn without bundles (mips.ts). Both must give, to the last bit, what the browser and three.js would have.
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
  stdin: { contents: "import * as THREE from 'three/webgpu'; import { byHand } from './src/by-hand'; import { plainMips } from './src/mips'; Object.assign(window, { THREE, byHand, plainMips });", resolveDir: viewer, loader: 'ts' },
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
    byHand(r);
    plainMips(r);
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
    return { sums, wrong };
  });
  await page.close();
  return got;
}
const [theirs, ours] = [await sent('byhand=off&mips=bundles'), await sent('byhand=on')];
await browser.close();
let bad = 0;
for (const w of [...theirs.wrong, ...ours.wrong]) { bad++; console.log('WRONG', w); }
for (const [k, v] of Object.entries(theirs.sums)) { const same = ours.sums[k] === v; if (!same) bad++; console.log(same ? 'same ' : 'OTHER', k); }
if (new Set(Object.values(theirs.sums)).size < 4) { bad++; console.log('WRONG: flipping or color changed nothing, so this proves nothing'); }
process.exit(bad ? 1 : 0);
