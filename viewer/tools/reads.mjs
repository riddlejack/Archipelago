// What a pixel costs, as a picture: how many times the shader behind it reads a texture, counted in the shader itself while it runs, so
// what an If skips is not counted. Needs no graphics card, and is the same on every machine.
//   node tools/reads.mjs --world DIR [--port 5173] [--at x,y,z,yaw,pitch,vfov]... [--query "&less=yonder"] [--out /tmp/reads]
// Prints the mean and the worst pixels, and what every material on the picture takes (its share of the picture, reads a pixel, the length
// of its shader); OUT-1.jpg is dark where a pixel is cheap and red, then white, where it is dear.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { world: { type: 'string' }, port: { type: 'string', default: '5173' }, at: { type: 'string', multiple: true, default: [] }, query: { type: 'string', default: '' }, out: { type: 'string', default: '/tmp/reads' }, size: { type: 'string', default: '640x400' } } });
const { chromium } = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright');
const [width, height] = o.size.split('x').map(Number);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (e) => console.log('error', e.message.slice(0, 300)));
await page.addInitScript(() => {
  const kinds = [['sampler2D', 'vec2', 'ivec2'], ['sampler2DArray', 'vec3', 'ivec3'], ['sampler3D', 'vec3', 'ivec3'], ['samplerCube', 'vec3'], ['sampler2DShadow', 'vec3'], ['sampler2DArrayShadow', 'vec4'], ['usampler2D', 'vec2', 'ivec2', 'uvec4'], ['isampler2D', 'vec2', 'ivec2', 'ivec4']];
  let head = 'int reads_ = 0;\n';
  for (const [s, p, i, r] of kinds) {
    const shade = s.endsWith('Shadow'), out = r ?? (shade ? 'float' : 'vec4'), d = s === 'sampler3D' || s === 'samplerCube' ? 'vec3' : 'vec2', a = `highp ${s} s, ${p} p`;
    head += `${out} texture_(${a}) { reads_++; return texture(s, p); }\n`;
    if (!s.endsWith('ArrayShadow')) head += `${out} textureLod_(${a}, float l) { reads_++; return textureLod(s, p, l); }\n`;
    if (!shade) head += `${out} texture_(${a}, float b) { reads_++; return texture(s, p, b); }\n`;
    head += `${out} textureGrad_(${a}, ${d} x, ${d} y) { reads_++; return textureGrad(s, p, x, y); }\n`;
    if (i) head += `${out} texelFetch_(highp ${s} s, ${i} p, int l) { reads_++; return texelFetch(s, p, l); }\n`;
  }
  const G = WebGL2RenderingContext.prototype, was = G.shaderSource;
  window.reads = { on: false, codes: [], names: null };
  G.shaderSource = function (shader, code) {
    const out = /layout\(\s*location\s*=\s*0\s*\)\s*out\s+\w*\s*vec4\s+(\w+)/.exec(code)?.[1];
    if (window.reads.on && out && this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER) {
      const n = window.reads.codes.push(code), at = code.search(/\bvoid\s+main\s*\(/), end = code.lastIndexOf('}');
      const first = code.slice(0, at).search(/^\s*(vec\d|float|int|bool|mat\d|uvec\d|void|struct)\s+\w+\s*[({]/m), cut = first < 0 ? at : first;
      const swap = (t) => t.replace(/\b(texture|textureLod|textureGrad|texelFetch)\s*\(/g, '$1_(');
      code = code.slice(0, cut) + head + swap(code.slice(cut, end)) + `\n${out} = vec4(float(reads_), ${n}.0, 1.0, 1.0);\n}`;
    }
    was.call(this, shader, code);
  };
  // while it counts, nothing is blended but by itself: either the nearest alone, or everything drawn there added up
  for (const f of ['enable', 'disable']) { const own = G[f]; G[f] = function (what) { if (!(window.reads.on && what === this.BLEND)) own.call(this, what); }; window.reads[f] = own; }
  for (const f of ['blendFunc', 'blendFuncSeparate', 'blendEquation', 'blendEquationSeparate']) { const own = G[f]; G[f] = function (...q) { if (!window.reads.on) own.apply(this, q); }; window.reads[f] = own; }
  window.counted = async (a, r, w, h) => {
    const R = window.reads, gl = r.backend.gl, to = a.world.renderTarget.clone(), all = []; // (with the same kind of depth)
    to.setSize(w, h);
    to.texture.type = 1015;
    r._pipelines.programs.fragment.clear();
    const names = (R.names ??= new Map()), draw = r.backend.draw, veils = [];
    r.backend.draw = function (o, ...q) { names.set(o.pipeline.fragmentProgram.code, [o.object.name, o.material.name, o.object.parent?.name, o.material.type].filter(Boolean).slice(0, 3).join(' / ')); return draw.call(this, o, ...q); };
    a.scene.traverse((o) => { const sky = o.renderOrder >= 1000; if (sky || [o.material].flat().some((m) => m?.transparent || m?.depthTest === false)) veils.push([o, o.layers.mask, sky]); });
    const blend = gl.isEnabled(gl.BLEND);
    R.on = true;
    for (const sum of [false, true]) {
      R[sum ? 'enable' : 'disable'].call(gl, gl.BLEND);
      R.blendEquation.call(gl, gl.FUNC_ADD);
      R.blendFunc.call(gl, gl.ONE, gl.ONE);
      for (const [o, mask, sky] of veils) o.layers.mask = sum && !sky ? mask : 0; // (what lets something through would hide what is behind it)
      r.setRenderTarget(to);
      const back = a.scene.background;
      a.scene.background = null;
      r.setClearColor(0, 0);
      r.clear();
      await a.shaders.whole(() => r.render(a.scene, a.camera));
      a.scene.background = back;
      r.setRenderTarget(null);
      all.push(await r.readRenderTargetPixelsAsync(to, 0, 0, w, h));
    }
    R.on = false;
    r.backend.draw = draw;
    for (const [o, mask] of veils) o.layers.mask = mask;
    R[blend ? 'enable' : 'disable'].call(gl, gl.BLEND);
    to.dispose();
    const [top, sum] = all;
    const by = new Map(), N = w * h, q = [];
    let total = 0, laid = 0;
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let i = 0; i < N; i++) {
      const n = top[4 * i], id = top[4 * i + 1], b = by.get(id) ?? by.set(id, { px: 0, n: 0, most: 0 }).get(id);
      b.px++; b.n += n; b.most = Math.max(b.most, n); q.push(n); total += sum[4 * i]; laid += sum[4 * i + 2];
      const t = n / 100, j = 4 * ((h - 1 - ((i / w) | 0)) * w + (i % w));
      im.data[j] = 255 * Math.min(1, t * 1.5); im.data[j + 1] = 255 * Math.min(1, Math.max(0, t * 1.5 - 1)); im.data[j + 2] = 255 * Math.min(1, Math.max(0, t - 1.5)); im.data[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    q.sort((x, y) => x - y);
    const lines = [`reads a pixel: ${(q.reduce((x, y) => x + y, 0) / N).toFixed(1)} on what is seen, half have more than ${q[N >> 1]}, one in twenty more than ${q[Math.floor(N * 0.95)]}; with all that is drawn over ${(total / N).toFixed(1)}, ${(laid / N).toFixed(2)} times over`];
    for (const [id, b] of [...by].sort((x, y) => y[1].n - x[1].n).slice(0, 14)) {
      const code = R.codes[id - 1] ?? '';
      lines.push(`${((100 * b.px) / N).toFixed(1).padStart(5)}% of the picture  ${(b.n / b.px).toFixed(0).padStart(4)} reads a pixel, at most ${b.most}  ${String((code.match(/\b(texture|textureLod|textureGrad|texelFetch)\s*\(/g) ?? []).length).padStart(4)} written  ${String(code.split('\n').length).padStart(5)} lines  ${names.get(code) ?? 'sky'}`);
    }
    return { text: lines.join('\n'), url: c.toDataURL('image/jpeg', 0.92), codes: R.codes.map((code) => [names.get(code), code]) };
  };
});
await page.goto(`http://localhost:${o.port}/?world=/@fs${resolve(o.world)}/&hold&webgl${o.query}`);
await page.waitForFunction(() => window.photocopy?.ready, null, { timeout: 600000 });
let i = 0;
for (const v of o.at.length ? o.at : [null]) {
  const got = await page.evaluate(async ({ v, width, height }) => {
    const a = window.photocopy, r = a.renderer;
    if (v) { const [x, y, z, yaw, pitch, vfov] = v.split(',').map(Number); a.pose({ position: [x, y, z], yaw, pitch, roll: 0, vfov: vfov || 48 }); }
    await a.steady();
    return await window.counted(a, r, width, height);
  }, { v, width, height });
  i++;
  console.log(got.text);
  writeFileSync(`${o.out}-${i}.jpg`, Buffer.from(got.url.split(',')[1], 'base64'));
}
await browser.close();
