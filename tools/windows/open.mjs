// Opens worlds saved as one file in the browsers of a Windows computer, by Windows' own graphics (D3D12), and says what they get and what goes wrong.
//   node tools/windows/open.mjs card                      which switches give this browser a card, if it has none of its own; prints them
//   node tools/windows/open.mjs open OUT valley.html ...  opens each with WebGL and keeps a picture; with WEBGPU=1 by WebGPU too, which Windows without a card doesn't get done in seven minutes
// GitHub's Windows machines have no graphics card. Windows then draws by itself (WARP), through the same translation of every shader that a real card needs:
// what is refused there is refused on a visitor's laptop. Its times say nothing.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const pw = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright-core'), channel = process.env.CHANNEL || 'chrome';
const WAYS = [[], ['--enable-unsafe-webgpu'], ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'], ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=AllowD3D11WarpFallback'],
  ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11-warp'], ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11-warp', '--in-process-gpu']];

async function asks(flags, headless) {
  const b = await pw.chromium.launch({ channel, headless, args: ['--disable-gpu-watchdog', ...flags] });
  try {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<title>card</title>' }));
    await p.goto('http://localhost/');
    return [b.version(), await p.evaluate(async () => {
      const say = async (o) => { const a = await navigator.gpu?.requestAdapter(o), i = a?.info; return a ? [i.vendor, i.architecture, i.description, i.isFallbackAdapter ? 'fallback' : ''].join(' / ') : null; };
      const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info');
      return { webgpu: await say(), asked: await say({ forceFallbackAdapter: true }), webgl: gl && gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
    })];
  } finally { await b.close(); }
}

if (process.argv[2] === 'card') {
  for (const headless of [true, false]) for (const w of WAYS) {
    const [v, got] = await asks(w, headless).catch((e) => ['', String(e).slice(0, 200)]);
    console.log(`TOLD ${channel} ${v} ${headless ? 'unseen' : 'seen'} ${w.join(' ') || 'as it is'}: ${JSON.stringify(got)}`);
  }
} else {
  const out = resolve(process.argv[3]), flags = (process.env.CARD ?? '').split(' ').filter(Boolean);
  let bad = 0;
  mkdirSync(out, { recursive: true });
  for (const file of process.argv.slice(4)) for (const how of process.env.WEBGPU ? ['', '&webgl'] : ['&webgl']) {
    const name = `${basename(file, '.html')}-${channel}${how ? '-webgl' : ''}`, b = await pw.chromium.launch({ channel, headless: !process.env.SEEN, args: ['--disable-gpu-watchdog', '--hide-scrollbars', '--mute-audio', ...flags] }), trouble = [], t = Date.now();
    try {
      const p = await b.newPage({ viewport: { width: 960, height: 540 } });
      p.on('pageerror', (e) => trouble.push(String(e.stack ?? e).slice(0, 500)));
      p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /GPU|shader|HLSL|DXC|D3D/i.test(m.text()))) trouble.push(m.text().slice(0, 700)); });
      p.on('crash', () => trouble.push('the page died'));
      await p.goto(`${pathToFileURL(resolve(file))}?show${how}`, { waitUntil: 'commit' });
      await p.waitForFunction(() => window.photocopy?.ready || document.getElementById('status')?.textContent, null, { timeout: 420000 });
      const says = await p.evaluate(() => ({ ready: !!window.photocopy?.ready, by: window.photocopy?.renderer?.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL', status: document.getElementById('status')?.textContent })), ready = Math.round((Date.now() - t) / 1000);
      await p.waitForTimeout(45000); // (what comes late: shaders, plants, people)
      writeFileSync(join(out, `${name}.jpg`), await p.screenshot({ type: 'jpeg', quality: 88, timeout: 240000 }));
      console.log(`TOLD ${name}: ${JSON.stringify({ ...says, seconds: ready })}`);
      if (!says.ready) bad++;
    } catch (e) { trouble.push(String(e).slice(0, 300)); bad++; }
    for (const x of new Set(trouble)) console.log(`TOLD ${name} TROUBLE ${x}`);
    await Promise.race([b.close(), new Promise((r) => setTimeout(r, 20000))]);
  }
  process.exit(bad ? 1 : 0);
}
