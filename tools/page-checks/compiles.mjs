// What is made after the reveal (islands-engine-r6, P1): every pipeline three makes once an island is shown, named,
// and every frame that creates or uploads a lot, through the audit's two cold motions (audit.mjs: the low flight, 2 m
// over the west edge with W held to the east edge; then the fast move from the start pose). Headless at device
// pixels, one fresh Chrome per island, the governor held at tier 0 as the audit holds it. Not a timing tool: no lock
// is taken and no frame time here is to be read as cost (the laptop's frames over 50 ms come from audit.mjs).
//
//   node tools/page-checks/compiles.mjs <islands page url> <outDir> [island ...]
//   WEBGL=1 adds &webgl; QUERY_<island> adds to an island's address (the shipping ones by default, as audit.mjs);
//   ORDER=fast,flight runs the fast move first.
//
// Per island it writes <outDir>/<island>[-webgl].json: ready (wall ms), info().pipelines at the reveal, and `made`,
// one record per pipeline made after the reveal: the phase (idle: the start view for 3 s; flight; fast), the pass
// (scene, the slab's shadow map, a near shadow layer, a compute, an output), the object (name, type, the path of
// named parents) and material (type, name), what made it appear (late: the object was not in the scene at the reveal;
// shown: it was there but hidden, itself or a parent; material: its material was not there at the reveal; again: a
// render object that had a pipeline asked for a new one; else first: a pass the reveal never drew it in), sync or not,
// whether its vertex or fragment shader was new, and the ms the call took on the page's thread. `big`: every texture
// or buffer created, and every upload, of 1 MB or more, with its label and the top of the stack; `heavy`: the frames
// (from the audit's spy) that created or uploaded more than 4 MB, with the big records inside them. And a table,
// <outDir>/table[-webgl].md, the records grouped.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';
import { SPY } from './audit-spy.mjs';

const [url, outDir, ...names] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('usage: node tools/page-checks/compiles.mjs <islands page url> <outDir> [island ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const ISLANDS = names.length ? names : ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'];
const WEBGL = process.env.WEBGL === '1';
const ORDER = (process.env.ORDER ?? 'flight,fast').split(',');
const QUERY = { abisko: 'cut=shore100', 'sand-to-sea': 'extent=cb&plants=kit' };
const W = 2000, H = 1200, DPR = 2;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

// ---- the page's side: hooks on three's pipeline cache and the GPU device, installed once the island is up
const HOOKS = `(() => {
  const ctx = __island.handle.ctx, R = ctx.renderer, P = R._pipelines;
  if (window.__compiles) return 'again';
  const L = window.__compiles = { phase: 'start', made: [], big: [], attrs: [], errors: [] };
  const KEYS = ${process.env.KEYS === '1'};
  const now = () => performance.now();
  // the scene at the reveal: objects (shown or not), materials
  const seen = new Map(), mats = new Set();
  const shownOf = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  ctx.scene.traverse((o) => { seen.set(o.id, shownOf(o)); for (const m of [].concat(o.material || [])) if (m) mats.add(m.id); });
  const path = (o) => { const a = []; for (let p = o; p && a.length < 5; p = p.parent) if (p.name) a.push(p.name); return a.reverse().join(' / '); };
  const utils = R.backend.utils;
  const fmt = (c) => { try { return utils.getCurrentColorFormat ? String(utils.getCurrentColorFormat(c)) : ''; } catch { return ''; } };
  const target = (c) => {
    const rt = c.renderTarget;
    if (!rt) return 'canvas';
    const t = rt.texture || (rt.textures && rt.textures[0]);
    return (t && t.name ? t.name : 'target') + (rt.depth > 1 ? '[' + c.activeCubeFace + ']' : '') + ' ' + rt.width + 'x' + rt.height;
  };
  const passOf = (ro) => {
    const t = target(ro.context);
    if (/NearShadow/.test(t)) return 'near shadow';
    if (ro.material && ro.material.isShadowPassMaterial) return /^ShadowMap/.test(t) ? 'slab shadow' : 'shadow';
    if (/^ShadowMap/.test(t)) return 'slab shadow';
    if (t === 'canvas') return 'output';
    return 'scene';
  };
  const getR = P.getForRender.bind(P);
  P.getForRender = function (ro, promises) {
    const n0 = P.caches.size, v0 = P.programs.vertex.size, f0 = P.programs.fragment.size;
    const had = !!(P.get(ro) && P.get(ro).pipeline);
    const t0 = now();
    const out = getR(ro, promises);
    if (P.caches.size > n0) {
      try {
        const o = ro.object, m = ro.material;
        const base = o.material && !Array.isArray(o.material) ? o.material : null;
        const cause = !seen.has(o.id) ? 'late' : seen.get(o.id) === false ? 'shown' : base && !mats.has(base.id) ? 'material' : had ? 'again' : 'first';
        L.made.push({ phase: L.phase, t: Math.round(now()), ms: +(now() - t0).toFixed(2), kind: 'render', sync: !promises, pass: passOf(ro), target: target(ro.context), format: fmt(ro.context), samples: ro.context.sampleCount,
          object: o.name || '', type: o.type + (o.isInstancedMesh ? '(inst ' + o.count + ')' : ''), path: path(o.parent), material: (m.type || '') + (m.name ? ' "' + m.name + '"' : ''), objMaterial: base ? (base.type || '') + (base.name ? ' "' + base.name + '"' : '') : '',
          cause, newVS: P.programs.vertex.size - v0, newFS: P.programs.fragment.size - f0, tier: ctx.governor.tier, camera: ro.camera && ro.camera.type,
          ...(KEYS ? (() => { const pl = P.get(ro).pipeline, key = pl && pl.cacheKey, st = pl ? pl.vertexProgram.id + ',' + pl.fragmentProgram.id + ',' : '';
            return { key, sameStages: [...P.caches.keys()].filter((k) => k !== key && k.startsWith(st)).slice(0, 4), vs: pl && pl.vertexProgram.code ? pl.vertexProgram.code.length : null }; })() : {}) });
      } catch (e) { L.errors.push(String(e)); }
    }
    return out;
  };
  const getC = P.getForCompute.bind(P);
  P.getForCompute = function (node, bindings, promises) {
    const n0 = P.caches.size, t0 = now();
    const out = getC(node, bindings, promises);
    if (P.caches.size > n0) L.made.push({ phase: L.phase, t: Math.round(now()), ms: +(now() - t0).toFixed(2), kind: 'compute', sync: !promises, pass: 'compute', object: node.name || node.label || '', type: node.constructor && node.constructor.name, cause: 'first', tier: ctx.governor.tier });
    return out;
  };
  // whose geometry an attribute of 1 MB or more is, when three creates or uploads it (the owner's name and the attribute's)
  const ownerOf = (attr) => {
    let found = '';
    ctx.scene.traverse((o) => {
      if (found) return;
      const g = o.geometry;
      if (o.instanceMatrix === attr) found = (o.name || o.type) + '.instanceMatrix';
      else if (g) for (const [k, a] of Object.entries(g.attributes)) if (a === attr || a.data === attr) { found = (o.name || o.type) + '.' + k; break; }
      if (!found && g && g.index === attr) found = (o.name || o.type) + '.index';
    });
    return found || '?';
  };
  const B = R.backend;
  for (const m of ['createAttribute', 'updateAttribute']) {
    const f = B[m] && B[m].bind(B);
    if (!f) continue;
    B[m] = (attr, ...rest) => {
      try {
        const a = attr.isInterleavedBufferAttribute ? attr.data : attr;
        const ranges = a.updateRanges && a.updateRanges.length ? a.updateRanges.reduce((s, r) => s + r.count, 0) * (a.array.BYTES_PER_ELEMENT || 4) : a.array.byteLength;
        const bytes = m === 'createAttribute' ? a.array.byteLength : ranges;
        if (bytes >= 1 << 20) L.attrs.push({ phase: L.phase, t: Math.round(now()), what: m, MB: +(bytes / 1048576).toFixed(2), owner: ownerOf(attr) });
      } catch (e) { L.errors.push(String(e)); }
      return f(attr, ...rest);
    };
  }
  // big creations and uploads (WebGPU)
  const dev = R.backend.device;
  if (dev) {
    const stack = () => (new Error().stack || '').split('\\n').slice(2, 9).map((s) => s.trim().replace(/^at /, '').replace(/https?:\\/\\/[^/]+/, '').replace(/\\?v=[0-9a-f]+/, '')).join(' < ');
    const BPP = { r8unorm: 1, rg8unorm: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, r16float: 2, rg16float: 4, rgba16float: 8, r32float: 4, rg32float: 8, rgba32float: 16, depth32float: 4, depth24plus: 4, 'depth24plus-stencil8': 4, r16uint: 2, r32uint: 4, rgba16uint: 8, rgba32uint: 16 };
    const add = (what, label, bytes) => { if (bytes >= 1 << 20) L.big.push({ phase: L.phase, t: Math.round(now()), what, label: label || '', MB: +(bytes / 1048576).toFixed(2), stack: stack() }); };
    const ct = dev.createTexture.bind(dev);
    dev.createTexture = (d) => { try { const s = d.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, z = s.depthOrArrayLayers ?? s[2] ?? 1; add('createTexture ' + d.format, d.label, w * h * z * (BPP[d.format] || 4) * (d.mipLevelCount > 1 ? 1.33 : 1) * (d.sampleCount || 1)); } catch {} return ct(d); };
    const cb = dev.createBuffer.bind(dev);
    dev.createBuffer = (d) => { try { add('createBuffer', d.label, d.size); } catch {} return cb(d); };
    const q = dev.queue;
    const wt = q.writeTexture.bind(q);
    q.writeTexture = (dst, data, layout, size) => { try { const w = size.width ?? size[0], h = size.height ?? size[1] ?? 1, z = size.depthOrArrayLayers ?? size[2] ?? 1; add('writeTexture', dst.texture && dst.texture.label, w * h * z * (BPP[dst.texture && dst.texture.format] || 4)); } catch {} return wt(dst, data, layout, size); };
    const wb = q.writeBuffer.bind(q);
    q.writeBuffer = (buf, off, data, dOff, size) => { try { const B = data.BYTES_PER_ELEMENT || 1; add('writeBuffer', buf.label, size !== undefined ? size * B : data.byteLength - (dOff || 0) * B); } catch {} return wb(buf, off, data, dOff, size); };
    const ce = q.copyExternalImageToTexture.bind(q);
    q.copyExternalImageToTexture = (src, dst, size) => { try { const w = size.width ?? size[0], h = size.height ?? size[1] ?? 1; add('copyExternalImage', dst.texture && dst.texture.label, w * h * 4); } catch {} return ce(src, dst, size); };
  }
  return 'ok';
})()`;

// ---- from the document's start: every GPU pipeline made, with three's label (renderPipeline_<material>_<id>), so
// the ones the reveal's first frame makes on the page's thread (after island:compile) can be named too
const PIPELOG = `(() => {
  if (typeof GPUDevice === 'undefined' || window.__pipeLog) return;
  const L = window.__pipeLog = [];
  const P = GPUDevice.prototype;
  for (const [name, sync] of [['createRenderPipeline', true], ['createRenderPipelineAsync', false], ['createComputePipeline', true], ['createComputePipelineAsync', false]]) {
    const f = P[name];
    P[name] = function (d) { try { L.push([Math.round(performance.now()), sync ? 1 : 0, (d && d.label) || '']); } catch {} return f.apply(this, arguments); };
  }
})();`;

// ---- the audit's motions (audit.mjs, copied)
const VK = { KeyW: 87 };
let page;
const ev = (x) => page.ev(x);
const key = (type, code, k) => page.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: VK[code] ?? 0, nativeVirtualKeyCode: VK[code] ?? 0, ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) });
const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
async function lowFlight() {
  const info = await ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, hw = ctx.slab.width / 2; const g = rig.ground ? rig.ground(-hw, 0) : ctx.heightAt(-hw, 0); __island.setPose({ eye: [-hw, g + 2, 0], heading: -90, pitch: 0 }); return { hw }; })()`);
  await sleep(3000);
  await key('keyDown', 'KeyW', 'w');
  const t0 = Date.now();
  let x = -info.hw;
  while (Date.now() - t0 < 20000 && x <= info.hw) { await sleep(100); x = await ev('__island.pose().eye[0]'); }
  await key('keyUp', 'KeyW', 'w');
  await sleep(300);
  return { seconds: +((Date.now() - t0) / 1000).toFixed(1), crossed: x > info.hw };
}
async function fastMove(start) {
  await ev(`__island.setPose(${JSON.stringify(start)})`);
  await sleep(500);
  const cx = W / 2, cy = H / 2;
  await mouse('mouseMoved', cx, cy);
  await mouse('mousePressed', cx, cy, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 30; i++) { await mouse('mouseMoved', cx + i * 20, cy, { button: 'left', buttons: 1 }); await sleep(16); }
  for (let i = 29; i >= 0; i--) { await mouse('mouseMoved', cx + i * 20, cy, { button: 'left', buttons: 1 }); await sleep(16); }
  await mouse('mouseReleased', cx, cy, { button: 'left', buttons: 0, clickCount: 1 });
  await key('keyDown', 'KeyW', 'w');
  await sleep(3000);
  await key('keyUp', 'KeyW', 'w');
  for (let i = 0; i < 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -120 }); await sleep(33); }
  for (let i = 0; i < 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 120 }); await sleep(33); }
  await sleep(600);
}

/** Frames over 50 ms and frames that created or uploaded more than 4 MB, from the spy's records. */
function heavyFrames(frames, big, phase) {
  const rf = frames.filter((f) => f.kind === 'raf');
  const out = { over50: 0, max: 0, heavy: [], made: 0 };
  for (let i = 1; i < rf.length; i++) {
    const f = rf[i], p = rf[i - 1], d = f.ts - p.ts;
    if (d > 50) out.over50++;
    out.max = Math.max(out.max, d);
  }
  for (let i = 0; i < rf.length; i++) {
    const f = rf[i];
    out.made += (f.rpipe || 0) + (f.cpipe || 0) + (f.rpipeA || 0) + (f.cpipeA || 0);
    const created = ((f.texB || 0) + (f.bufB || 0)) / 2 ** 20, uploaded = ((f.wtB || 0) + (f.extB || 0) + (f.wbB || 0)) / 2 ** 20;
    if (created > 4 || uploaded > 4) {
      const t1 = rf[i + 1] ? rf[i + 1].t0 : Infinity;
      out.heavy.push({ t0: Math.round(f.t0), gap: rf[i + 1] ? +(rf[i + 1].ts - f.ts).toFixed(1) : null, created_MB: +created.toFixed(1), uploaded_MB: +uploaded.toFixed(1), wb_MB: +((f.wbB || 0) / 2 ** 20).toFixed(1), what: big.filter((b) => b.phase === phase && b.t >= f.t0 - 1 && b.t < t1).map((b) => `${b.what} ${b.label} ${b.MB} MB | ${b.stack.slice(0, 300)}`) });
    }
  }
  out.max = +out.max.toFixed(1);
  return out;
}

const all = {};
for (const island of ISLANDS) {
  const extra = [QUERY[island], WEBGL ? 'webgl' : '', 'tier=0', process.env[`QUERY_${island.replace(/-/g, '_')}`]].filter(Boolean).join('&');
  const href = `${url}?island=${island}&${extra}`;
  const R = { island, href, at: new Date().toISOString(), problems: [] };
  const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'compiles-', args: ['--enable-webgpu-developer-features'] });
  page = chrome.page;
  page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') R.problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') R.problems.push('console.error: ' + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
  });
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PIPELOG });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY });
    await setViewport(page, W, H, DPR);
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const t0 = Date.now();
    await page.send('Page.navigate', { url: href });
    let up = false;
    for (let i = 0; i < 600 && !up; i++) { up = (await ev('typeof window.__island === "object" && window.__island !== null')) === true; if (!up) await sleep(50); }
    const st = await ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed " + e), new Promise((r) => setTimeout(() => r("timeout"), 90000))])');
    if (st !== 'ready') throw new Error('island ' + st);
    R.ready_ms = Date.now() - t0;
    R.hooks = await ev(HOOKS);
    if (await ev('!!window.__islandsPage')) for (let i = 0; i < 300; i++) { const s = await ev('__islandsPage.state()'); if (s && s.up && !s.running) break; await sleep(50); }
    R.marks = await ev(`Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('island:')).map((m) => [m.name.slice(7), Math.round(m.startTime)]))`);
    R.pipelines = await ev('__island.info().pipelines');
    // the first frame's and those between it and the hooks, by label (sync ones are made on the page's thread)
    const plog = (await ev('window.__pipeLog || []')) ?? [];
    const cm = R.marks.compile ?? 0;
    R.firstFrame = plog.filter(([t]) => t >= cm).map(([t, sync, label]) => ({ t, sync: !!sync, label, at: t <= (R.marks['first-frame'] ?? Infinity) ? 'first frame' : 'after the reveal, before the hooks' }));
    R.start = await ev('(() => { const p = __island.pose(); const s = { eye: p.eye, heading: p.heading, pitch: p.pitch }; __island.setPose(s); return s; })()');
    await ev(`__compiles.phase = 'idle'`);
    await sleep(3000);
    R.motion = {};
    for (const m of ORDER) {
      await ev(`__compiles.phase = '${m}'`);
      await ev('__spy.start()');
      R.motion[m] = { extra: m === 'flight' ? await lowFlight() : await fastMove(R.start) };
      await ev('__spy.stop()');
      const got = await ev('__spy.take()');
      const big = await ev('__compiles.big');
      Object.assign(R.motion[m], heavyFrames(got.frames ?? [], big, m));
    }
    await ev(`__compiles.phase = 'after'`);
    const L = await ev('({ made: __compiles.made, big: __compiles.big, attrs: __compiles.attrs, errors: __compiles.errors })');
    R.made = L.made; R.big = L.big; R.attrs = L.attrs; R.hookErrors = L.errors;
    R.after = await ev('__island.info().pipelines');
  } catch (e) {
    R.problems.push('run: ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' '));
  } finally {
    await chrome.close();
  }
  writeFileSync(join(outDir, `${island}${WEBGL ? '-webgl' : ''}.json`), JSON.stringify(R, null, 1));
  const by = (ph) => (R.made ?? []).filter((x) => x.phase === ph).length;
  log(island, `ready ${R.ready_ms} ms; reveal ${JSON.stringify(R.pipelines)}; made idle ${by('idle')} flight ${by('flight')} fast ${by('fast')}; spy flight ${R.motion?.flight?.made} fast ${R.motion?.fast?.made}; heavy ${(R.motion?.flight?.heavy ?? []).length}+${(R.motion?.fast?.heavy ?? []).length}; problems ${R.problems.length}`);
  all[island] = R;
}

// ---- the table: the records grouped
const lines = [`# Pipelines made after the reveal (${WEBGL ? 'WebGL2' : 'WebGPU'}; ${url}; ${new Date().toISOString()})`, ''];
for (const [island, R] of Object.entries(all)) {
  lines.push(`## ${island}: ready ${R.ready_ms} ms, reveal ${JSON.stringify(R.pipelines)}`, '');
  if (R.firstFrame?.length) lines.push(`after island:compile, by label: ${R.firstFrame.map((x) => `${x.at === 'first frame' ? 'first' : 'next'}${x.sync ? '' : ' async'} ${x.label}`).join('; ')}`, '');
  const g = new Map();
  for (const x of R.made ?? []) {
    const k = [x.phase, x.pass, x.cause, x.sync ? 'sync' : 'async', x.path || '', x.object, x.type, x.material, x.target ?? ''].join(' | ');
    const e = g.get(k) ?? { n: 0, ms: 0, vs: 0, fs: 0 };
    e.n++; e.ms += x.ms; e.vs += x.newVS || 0; e.fs += x.newFS || 0;
    g.set(k, e);
  }
  lines.push('| phase | pass | cause | sync | path | object | type | material | target | n | ms | new VS/FS |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const [k, e] of g) lines.push(`| ${k} | ${e.n} | ${e.ms.toFixed(1)} | ${e.vs}/${e.fs} |`);
  for (const m of ORDER) {
    const M = R.motion?.[m];
    if (!M) continue;
    lines.push('', `${m}: frames over 50 ms ${M.over50}, max ${M.max} ms (headless, not timed under the lock); frames over 4 MB: ${M.heavy.length}`);
    for (const h of M.heavy) lines.push(`- at ${h.t0}: created ${h.created_MB} MB, uploaded ${h.uploaded_MB} MB (writeBuffer ${h.wb_MB}), gap ${h.gap} ms: ${h.what.slice(0, 6).join(' ;; ') || '(spread over many small calls)'}`);
  }
  if (R.problems.length) lines.push('', 'problems: ' + R.problems.slice(0, 6).join(' ; '));
  lines.push('');
}
writeFileSync(join(outDir, `table${WEBGL ? '-webgl' : ''}.md`), lines.join('\n'));
log('wrote', join(outDir, `table${WEBGL ? '-webgl' : ''}.md`));
process.exit(0);
