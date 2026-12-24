// Which graphics card do the browsers of this machine get, and is it a real one? Chrome out of sight, Chrome in a window, and Safari.
//   node tools/mac/probe.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

/** Runs in the page: what the card is called, what it allows, and how fast it paints a heavy shader over 1920 by 1080. */
async function look() {
  if (!navigator.gpu) return { webgpu: 'none', agent: navigator.userAgent };
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!a) return { webgpu: 'no adapter', agent: navigator.userAgent };
  const i = a.info ?? {}, timed = a.features.has('timestamp-query'), d = await a.requestDevice(), errors = [];
  d.addEventListener('uncapturederror', (e) => errors.push(e.error.message.slice(0, 200)));
  const code = `@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4 - 1, f32(i >> 1u) * 4 - 1, 0, 1); }
    @fragment fn f(@builtin(position) p: vec4f) -> @location(0) vec4f { var z = p.xy * 0.001; for (var k = 0; k < 200; k++) { z = vec2f(sin(z.x * 1.3 + z.y), cos(z.y * 1.7 - z.x)); } return vec4f(z, 0.5, 1); }`;
  const module = d.createShaderModule({ code }), t = d.createTexture({ size: [1920, 1080], format: 'rgba8unorm', usage: 17 });
  const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: 'rgba8unorm' }] } });
  const paint = async (n) => {
    const t0 = performance.now();
    for (let k = 0; k < n; k++) {
      const e = d.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(pipe); p.draw(3); p.end();
      d.queue.submit([e.finish()]);
    }
    const b = d.createBuffer({ size: 256, usage: 9 }), e = d.createCommandEncoder(); // read a pixel back, so that nobody can say done before it is
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: 256 }, [1, 1]);
    d.queue.submit([e.finish()]);
    await b.mapAsync(1);
    return (performance.now() - t0) / n;
  };
  await paint(2);
  const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info');
  return { card: { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description, fallback: i.isFallbackAdapter }, msAFrame: +(await paint(60)).toFixed(2), timed, errors,
    webgl: gl && gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER), features: [...a.features].join(' '), buffer: a.limits.maxBufferSize, textures: a.limits.maxSampledTexturesPerShaderStage, cores: navigator.hardwareConcurrency, agent: navigator.userAgent };
}

const page = `<!doctype html><title>probe</title><script type=module>(${look})().catch((e) => ({ failed: String(e) })).then((r) => fetch('/said', { method: 'POST', body: JSON.stringify(r) }))</script>`;
let said;
const s = createServer((q, r) => {
  if (q.method !== 'POST') return r.setHeader('content-type', 'text/html').end(page);
  let b = ''; q.on('data', (c) => (b += c)).on('end', () => { r.end(); said(JSON.parse(b)); });
}).listen(0, '127.0.0.1');
await new Promise((ok) => s.once('listening', ok));
const url = `http://127.0.0.1:${s.address().port}/`, within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('no answer')), ms))]);
const ask = async (name, open) => {
  const answer = new Promise((ok) => (said = ok));
  let close;
  try { close = await open(); console.log(`${name}: ${JSON.stringify(await within(60000, answer), null, 1)}`); } catch (e) { console.log(`${name}: ${e.message}`); }
  await close?.();
};

const pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright-core');
for (const headless of [true, false]) await ask(headless ? 'Chrome, out of sight' : 'Chrome, in a window', async () => {
  const b = await pw.chromium.launch({ channel: 'chrome', headless, args: headless ? ['--headless=new'] : [] });
  await (await b.newPage()).goto(url);
  return () => b.close();
});
if (process.platform === 'darwin') await ask('Safari', async () => {
  const p = spawn('safaridriver', ['-p', '4455'], { stdio: 'inherit' }), at = 'http://127.0.0.1:4455/session';
  await new Promise((ok) => setTimeout(ok, 3000));
  const post = async (u, body) => { const j = await (await fetch(u, { method: 'POST', body: JSON.stringify(body) })).json(); if (j.value?.error) throw new Error(j.value.message); return j.value; };
  try {
    const { sessionId } = await within(60000, post(at, { capabilities: { alwaysMatch: { browserName: 'safari' } } }));
    await post(`${at}/${sessionId}/url`, { url });
    return async () => { await fetch(`${at}/${sessionId}`, { method: 'DELETE' }); p.kill(); };
  } catch (e) { p.kill(); throw e; }
});
s.close();
process.exit();
