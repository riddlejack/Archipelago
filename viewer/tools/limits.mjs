// How many textures each material of a world reads. WebGPU allows sixteen; a material that wants more is not drawn at all, and WebGL
// never complains. Fails if any does.  node tools/limits.mjs --world DIR [--port 5173] [--gpu] [--at x,y,z,yaw,pitch,vfov]...
// WebGL's count, the default, is the same to within what WebGPU keeps apart; --gpu asks WebGPU itself.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { world: { type: 'string' }, port: { type: 'string', default: '5173' }, gpu: { type: 'boolean', default: false }, at: { type: 'string', multiple: true, default: [] } } });
const { chromium } = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', ...(o.gpu ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] : [])] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } }), said = [];
page.on('console', (m) => { if (/exceed|maximum|invalid|bindings/i.test(m.text())) said.push(m.text().slice(0, 400)); });
await page.goto(`http://localhost:${o.port}/?world=/@fs${resolve(o.world)}/&hold${o.gpu ? '' : '&webgl'}`);
await page.waitForFunction(() => window.photocopy?.ready, null, { timeout: 300000 });
const seen = await page.evaluate(async (at) => {
  const a = window.photocopy;
  for (const v of [null, ...at]) {
    if (v) { const [x, y, z, yaw, pitch, vfov] = v.split(',').map(Number); a.pose({ position: [x, y, z], yaw, pitch, roll: 0, vfov: vfov || 48 }); }
    await a.steady();
  }
  const list = [];
  for (const stage of ['vertex', 'fragment']) for (const [code, p] of a.renderer._pipelines.programs[stage]) list.push({ stage, name: p.name || '', n: (code.match(/^\s*uniform\s+(highp |mediump |lowp )?[iu]?sampler/gm) ?? code.match(/:\s*texture_(?!storage)/g) ?? []).length, size: code.length });
  return list;
}, o.at);
await browser.close();
seen.sort((a, b) => b.n - a.n);
for (const s of seen.slice(0, 8)) console.log(`${String(s.n).padStart(3)}  ${s.stage} ${s.name} (${Math.round(s.size / 1000)} kB)`);
for (const s of new Set(said)) console.log(s);
if (!seen.length || seen[0].n > 16 || said.length) { console.log(seen.length ? 'too many' : 'no materials were seen'); process.exit(1); }
