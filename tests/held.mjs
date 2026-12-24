// Does a shader stay a number where a power or a root is asked of something below nought (viewer/src/held.ts)? Worked out by Chrome's own
// WebGPU, in software, for a row of numbers from -2 to 2.
//   node tests/held.mjs          (after npm ci in viewer/)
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
  stdin: { contents: "import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { holdRoots } from './src/held'; Object.assign(window, { THREE, TSL, holdRoots });", resolveDir: viewer, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'esnext',
})).outputFiles[0].text;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'] });
const page = await browser.newPage();
await page.route('http://localhost/**', (r) => r.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
await page.goto('http://localhost/');
await page.addScriptTag({ content: code });
const W = 64, ask = async (hold) => page.evaluate(async ([W, hold]) => {
  if (hold) holdRoots();
  const { screenCoordinate, pow, float, vec4, vec3 } = TSL, r = new THREE.WebGPURenderer({ canvas: document.createElement('canvas') });
  await r.init();
  const x = screenCoordinate.x.div(W).mul(4).sub(2).toVar(), rows = [], sums = [
    vec4(x.pow(2), x.pow(1.5), x.sqrt(), x.pow(3)), vec4(pow(x, 4), x.pow(float(0.7)), x.asin(), x.acos()), vec4(vec3(x, x.negate(), 1).pow(2.2), x.add(3).inverseSqrt()),
  ];
  for (const s of sums) {
    const t = new THREE.RenderTarget(W, 1, { type: THREE.FloatType, depthBuffer: false }), m = new THREE.NodeMaterial();
    m.fragmentNode = s; m.toneMapped = false; m.blending = THREE.NoBlending; m.depthTest = false;
    r.setRenderTarget(t);
    new THREE.QuadMesh(m).render(r);
    rows.push([...await r.readRenderTargetPixelsAsync(t, 0, 0, W, 1)].map((v) => (Number.isFinite(v) ? v : String(v))));
  }
  return { gpu: !!r.backend.isWebGPUBackend, rows };
}, [W, hold]);
const before = await ask(false), after = await ask(true);
await browser.close();
const root = (v, p) => Math.max(v, 0) ** p, sums = [
  (x) => [x * x, root(x, 1.5), root(x, 0.5), root(x, 3)], (x) => [x ** 4, root(x, 0.7), Math.asin(Math.min(1, Math.max(-1, x))), Math.acos(Math.min(1, Math.max(-1, x)))],
  (x) => [root(x, 2.2), root(-x, 2.2), 1, (x + 3) ** -0.5],
];
let bad = after.gpu ? 0 : 1, lost = 0;
if (bad) console.log('WRONG: this was not WebGPU');
sums.forEach((f, s) => { for (let i = 0; i < W; i++) f(((i + 0.5) / W) * 4 - 2).forEach((want, k) => {
  const got = after.rows[s][i * 4 + k];
  if (typeof before.rows[s][i * 4 + k] === 'string') lost++;
  if (!(Math.abs(got - want) < 2e-3 + Math.abs(want) * 2e-3) && bad++ < 8) console.log('WRONG', { row: s, k, x: ((i + 0.5) / W) * 4 - 2, want, got });
}); });
console.log(`${bad ? `${bad} WRONG` : 'ok'}: ${W * 12} sums; three.js alone gave no number for ${lost} of them on this card`);
process.exit(bad ? 1 : 0);
